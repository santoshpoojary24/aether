import { NextRequest, NextResponse } from "next/server";
import { getVerifiedGeminiModels } from "@/lib/ai/gemini-probe";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await checkRateLimit(ip, "general");
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const started = Date.now();
  const { snapshot, models } = await getVerifiedGeminiModels(true);
  const latencyMs = Date.now() - started;

  if (models.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        mode: snapshot.surface,
        latencyMs,
        availableModels: [],
        failedModels: snapshot.failedModels,
        error:
          snapshot.failedModels[0]?.reason ||
          "No Gemini models responded. Check GOOGLE_GENERATIVE_AI_API_KEY in .env.local.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    mode: snapshot.surface,
    latencyMs,
    availableModels: models,
    failedModels: snapshot.failedModels,
    verifiedAt: snapshot.verifiedAt,
  });
}
