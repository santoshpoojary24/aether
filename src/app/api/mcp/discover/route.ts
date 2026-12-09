import { checkRateLimit } from "@/lib/security/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { decryptSecret } from "@/lib/security/crypto";
import { assertSafeMcpUrl } from "@/lib/security/ssrf";
import { discoverMcpTools, ResolvedMcpServer } from "@/lib/mcp/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const DiscoverSchema = z.object({
  serverId: z.string().optional(),
  name: z.string().optional(),
  url: z.string().url().optional(),
  transport: z.enum(["streamable-http", "sse"]).default("streamable-http"),
  authHeaderName: z.string().optional(),
  authToken: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const __rlIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const __rlRes = await checkRateLimit(__rlIp, "mcp");
  if (!__rlRes.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded. Please try again shortly." }, { status: 429 });
  }
  try {
    const body = DiscoverSchema.parse(await req.json());
    const supabase = await createServerSupabase();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;

    let resolved: ResolvedMcpServer | null = null;

    if (body.serverId && supabase && user) {
      const { data } = await supabase
        .from("mcp_servers")
        .select("*")
        .eq("id", body.serverId)
        .eq("user_id", user.id)
        .single();

      if (data) {
        resolved = {
          id: data.id,
          name: data.name,
          url: data.url,
          transport: data.transport,
          authHeaderName: data.auth_header_name || "Authorization",
          authToken: data.auth_token_encrypted
            ? decryptSecret(data.auth_token_encrypted)
            : undefined,
        };
      }
    }

    if (!resolved) {
      if (!body.url) {
        return NextResponse.json({ error: "Server URL is required" }, { status: 400 });
      }
      assertSafeMcpUrl(body.url);
      resolved = {
        id: body.serverId || "ephemeral",
        name: body.name || "MCP Server",
        url: body.url,
        transport: body.transport,
        authHeaderName: body.authHeaderName || "Authorization",
        authToken: body.authToken,
      };
    }

    const tools = await discoverMcpTools(resolved);
    const syncedAt = new Date().toISOString();

    if (body.serverId && supabase && user) {
      await supabase
        .from("mcp_servers")
        .update({ cached_tools: tools, last_synced_at: syncedAt, updated_at: syncedAt })
        .eq("id", body.serverId)
        .eq("user_id", user.id);
    }

    return NextResponse.json({ tools, lastSyncedAt: syncedAt });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message || "Failed to discover MCP tools" },
      { status: 502 }
    );
  }
}
