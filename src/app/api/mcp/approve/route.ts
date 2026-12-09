import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { resolveToolApproval } from "@/lib/mcp/approval";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ApproveSchema = z.object({
  approvalId: z.string().min(1),
  decision: z.enum(["allow_once", "allow_chat", "deny"]),
});

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const actorId = user?.id ?? ip;

  const rl = await checkRateLimit(actorId, "mcp");
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = ApproveSchema.parse(await req.json());
    const resolved = await resolveToolApproval(body.approvalId, actorId, body.decision);
    if (!resolved) {
      return NextResponse.json(
        { error: "Approval request expired or already handled" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, decision: body.decision });
  } catch {
    return NextResponse.json({ error: "Invalid approval payload" }, { status: 400 });
  }
}
