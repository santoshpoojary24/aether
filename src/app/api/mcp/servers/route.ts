import { checkRateLimit } from "@/lib/security/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { assertSafeMcpUrl } from "@/lib/security/ssrf";
import { encryptSecret } from "@/lib/security/crypto";
import { discoverMcpTools } from "@/lib/mcp/client";
import { BILLING_PLANS } from "@/lib/razorpay/plans";
import { PlanTier } from "@/types/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateServerSchema = z.object({
  name: z.string().min(1).max(80),
  url: z.string().url(),
  transport: z.enum(["streamable-http", "sse"]).default("streamable-http"),
  authHeaderName: z.string().max(64).default("Authorization"),
  authToken: z.string().max(2048).optional(),
});

const PatchServerSchema = z.object({
  id: z.string().uuid(),
  isEnabled: z.boolean(),
});

export async function GET() {
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ servers: [], authenticated: false });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ servers: [], authenticated: false });

  const { data, error } = await supabase
    .from("mcp_servers")
    .select("id, name, url, transport, auth_header_name, auth_token_encrypted, is_enabled, cached_tools, last_synced_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    authenticated: true,
    servers: (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      url: row.url,
      transport: row.transport,
      authHeaderName: row.auth_header_name || "Authorization",
      hasAuthToken: Boolean(row.auth_token_encrypted),
      isEnabled: row.is_enabled,
      cachedTools: row.cached_tools ?? [],
      lastSyncedAt: row.last_synced_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  const __rlIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const __rlRes = await checkRateLimit(__rlIp, "mcp");
  if (!__rlRes.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded. Please try again shortly." }, { status: 429 });
  }
  let body: z.infer<typeof CreateServerSchema>;
  try {
    body = CreateServerSchema.parse(await req.json());
    assertSafeMcpUrl(body.url);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message || "Invalid MCP server configuration" },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabase();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  // Attempt live tool discovery immediately (non-fatal if remote server is currently offline)
  let discoveredTools: Awaited<ReturnType<typeof discoverMcpTools>> = [];
  let discoveryWarning: string | undefined;
  try {
    discoveredTools = await discoverMcpTools({
      id: "preview",
      name: body.name,
      url: body.url,
      transport: body.transport,
      authHeaderName: body.authHeaderName,
      authToken: body.authToken,
    });
  } catch (err) {
    discoveryWarning = (err as Error)?.message || "Saved, but initial tool sync failed";
  }

  // Local/unauthenticated ephemeral mode
  if (!supabase || !user) {
    return NextResponse.json({
      server: {
        id: crypto.randomUUID(),
        name: body.name,
        url: body.url,
        transport: body.transport,
        authHeaderName: body.authHeaderName,
        hasAuthToken: Boolean(body.authToken),
        authToken: body.authToken,
        isEnabled: true,
        cachedTools: discoveredTools,
        lastSyncedAt: discoveredTools.length > 0 ? new Date().toISOString() : null,
      },
      warning: discoveryWarning,
      persisted: false,
    });
  }

  // Enforce plan tier MCP server cap
  const [{ data: profile }, { count }] = await Promise.all([
    supabase.from("profiles").select("plan_tier").eq("id", user.id).single(),
    supabase.from("mcp_servers").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  const tier = (profile?.plan_tier as PlanTier) || "free";
  const maxAllowed = BILLING_PLANS[tier]?.maxMcpServers ?? 1;
  if ((count ?? 0) >= maxAllowed) {
    return NextResponse.json(
      {
        error: `Your ${BILLING_PLANS[tier].name} plan allows up to ${maxAllowed} MCP server(s). Upgrade to Pro or Ultra for more.`,
        code: "PLAN_LIMIT_REACHED",
      },
      { status: 402 }
    );
  }

  const encryptedToken = body.authToken?.trim()
    ? encryptSecret(body.authToken.trim())
    : null;

  const { data, error } = await supabase
    .from("mcp_servers")
    .insert({
      user_id: user.id,
      name: body.name,
      url: body.url,
      transport: body.transport,
      auth_header_name: body.authHeaderName,
      auth_token_encrypted: encryptedToken,
      is_enabled: true,
      cached_tools: discoveredTools,
      last_synced_at: discoveredTools.length > 0 ? new Date().toISOString() : null,
    })
    .select("id, name, url, transport, auth_header_name, auth_token_encrypted, is_enabled, cached_tools, last_synced_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    server: {
      id: data.id,
      name: data.name,
      url: data.url,
      transport: data.transport,
      authHeaderName: data.auth_header_name,
      hasAuthToken: Boolean(data.auth_token_encrypted),
      isEnabled: data.is_enabled,
      cachedTools: data.cached_tools ?? [],
      lastSyncedAt: data.last_synced_at,
    },
    warning: discoveryWarning,
    persisted: true,
  });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ ok: true });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: true });

  try {
    const body = PatchServerSchema.parse(await req.json());
    const { error } = await supabase
      .from("mcp_servers")
      .update({ is_enabled: body.isEnabled, updated_at: new Date().toISOString() })
      .eq("id", body.id)
      .eq("user_id", user.id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing server id" }, { status: 400 });

  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ ok: true });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: true });

  const { error } = await supabase
    .from("mcp_servers")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
