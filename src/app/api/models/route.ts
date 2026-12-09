import { NextRequest, NextResponse } from "next/server";
import { getVerifiedGeminiModels } from "@/lib/ai/gemini-probe";
import { isRazorpayConfigured } from "@/lib/razorpay/client";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const forceRefresh = new URL(req.url).searchParams.get("refresh") === "true";
  const { snapshot, models } = await getVerifiedGeminiModels(forceRefresh);
  const hasWorkingGemini = models.length > 0;

  return NextResponse.json({
    models, // ONLY live-verified available Gemini models!
    failedModels: snapshot.failedModels,
    verifiedAt: snapshot.verifiedAt,
    configured: { google: hasWorkingGemini },
    geminiKeyMode: snapshot.surface,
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
