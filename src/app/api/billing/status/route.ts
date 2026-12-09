import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getRazorpayPublicKeyId, isRazorpayConfigured } from "@/lib/razorpay/client";
import { BILLING_PLANS } from "@/lib/razorpay/plans";
import { BillingStatus, PlanTier } from "@/types/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const defaultBudget =
    Number(process.env.DAILY_TOKEN_BUDGET_DEFAULT) || BILLING_PLANS.free.dailyTokenBudget;

  const fallback: BillingStatus = {
    planTier: "free",
    subscriptionStatus: "inactive",
    dailyTokenBudget: defaultBudget,
    tokensUsedToday: 0,
    bonusTokens: 0,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    razorpayConfigured: isRazorpayConfigured(),
    razorpayKeyId: getRazorpayPublicKeyId(),
    hasActiveSubscription: false,
    authenticated: false,
  };

  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json(fallback);

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json(fallback);

  const { data: prof } = await supabase
    .from("profiles")
    .select(
      "plan_tier, subscription_status, razorpay_subscription_id, daily_token_budget, tokens_used_today, tokens_reset_at, bonus_tokens, current_period_end, cancel_at_period_end"
    )
    .eq("id", user.id)
    .single();

  if (!prof) {
    return NextResponse.json({ ...fallback, authenticated: true });
  }

  const resetAt = prof.tokens_reset_at ? new Date(prof.tokens_reset_at).getTime() : 0;
  const expired = Date.now() - resetAt > 24 * 60 * 60 * 1000;
  const planTier = (prof.plan_tier as PlanTier) || "free";

  const status: BillingStatus = {
    planTier,
    subscriptionStatus: prof.subscription_status || "inactive",
    dailyTokenBudget: prof.daily_token_budget || BILLING_PLANS[planTier].dailyTokenBudget,
    tokensUsedToday: expired ? 0 : prof.tokens_used_today ?? 0,
    bonusTokens: prof.bonus_tokens ?? 0,
    currentPeriodEnd: prof.current_period_end ?? null,
    cancelAtPeriodEnd: Boolean(prof.cancel_at_period_end),
    razorpayConfigured: isRazorpayConfigured(),
    razorpayKeyId: getRazorpayPublicKeyId(),
    hasActiveSubscription: Boolean(
      prof.razorpay_subscription_id &&
        ["active", "authenticated"].includes(prof.subscription_status || "")
    ),
    authenticated: true,
  };

  return NextResponse.json(status);
}
