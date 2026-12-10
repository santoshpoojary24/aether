import { NextRequest, NextResponse } from "next/server";
import { getAllVerifiedModels } from "@/lib/ai/multi-probe";
import { isRazorpayConfigured } from "@/lib/razorpay/client";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const forceRefresh = new URL(req.url).searchParams.get("refresh") === "true";
  const snapshot = await getAllVerifiedModels(forceRefresh);
  const hasWorkingGemini = snapshot.providerStatuses.google.working;

  return NextResponse.json({
    models: snapshot.models, // ONLY live-verified working models across all 6 providers!
    failedModels: snapshot.failedModels,
    providerStatuses: snapshot.providerStatuses,
    verifiedAt: snapshot.verifiedAt,
    configured: {
      google: snapshot.providerStatuses.google.working,
      cohere: snapshot.providerStatuses.cohere.working,
      nvidia: snapshot.providerStatuses.nvidia.working,
      openrouter: snapshot.providerStatuses.openrouter.working,
      xkiro: snapshot.providerStatuses.xkiro.working,
      agnes: snapshot.providerStatuses.agnes.working,
    },
    geminiKeyMode: snapshot.geminiSurface,
    features: {
      supabase: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ),
      webSearch: Boolean(process.env.TAVILY_API_KEY || hasWorkingGemini),
      liveVoice: hasWorkingGemini,
      mcpTools: true,
      razorpayBilling: isRazorpayConfigured(),
    },
  });
}
