import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getAllProviderKeyStatus } from "@/lib/ai/provider-registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await checkRateLimit(user?.id ?? ip, "general");
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const liveKey = process.env.GEMINI_LIVE_CLIENT_KEY?.trim();
  const model = process.env.GEMINI_LIVE_MODEL || "gemini-2.0-flash-exp";
  const keys = getAllProviderKeyStatus();
  const hasAnyProvider = Object.values(keys).some(Boolean);

  if (liveKey) {
    return NextResponse.json({
      mode: "gemini-live-websocket",
      model,
      wsUrl: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${liveKey}`,
      supportsLiveCamera: true,
      supportsBargeIn: true,
      frameIntervalMs: 1000,
    });
  }

  return NextResponse.json({
    mode: hasAnyProvider ? "gemini-multimodal-stream" : "browser-fallback",
    model: "gemini-2.5-flash",
    supportsLiveCamera: hasAnyProvider,
    supportsBargeIn: true,
    frameIntervalMs: 2000,
  });
}
