import { NextRequest, NextResponse } from "next/server";
import { getAllVerifiedModels } from "@/lib/ai/multi-probe";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await checkRateLimit(ip, "general");
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const started = Date.now();
  const snapshot = await getAllVerifiedModels(true);
  const latencyMs = Date.now() - started;

  if (snapshot.models.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        mode: snapshot.geminiSurface,
        latencyMs,
        availableModels: [],
        failedModels: snapshot.failedModels,
        providerStatuses: snapshot.providerStatuses,
        error:
          snapshot.failedModels[0]?.reason ||
          "No AI models responded. Check your API keys in .env.local or Vercel Environment Variables.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    mode: snapshot.geminiSurface,
    latencyMs,
    availableModels: snapshot.models,
    failedModels: snapshot.failedModels,
    providerStatuses: snapshot.providerStatuses,
    verifiedAt: snapshot.verifiedAt,
  });
}
