import { NextResponse } from "next/server";
import { getConfiguredProviders } from "@/lib/ai/providers";
import { isRazorpayConfigured } from "@/lib/razorpay/client";
import { isBrevoConfigured } from "@/lib/email/brevo";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const providers = getConfiguredProviders();
  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    providers: {
      google: providers.google,
      geminiKeyMode: providers.geminiKeyMode,
    },
    services: {
      supabase: isSupabaseServerConfigured(),
      razorpay: isRazorpayConfigured(),
      brevoOtp: isBrevoConfigured(),
      sentry: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
      upstashRedis: Boolean(
        process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
      ),
    },
  });
}
