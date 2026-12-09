import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  fetchRazorpayOrder,
  fetchRazorpaySubscription,
  verifyRazorpayOrderSignature,
  verifyRazorpaySubscriptionSignature,
} from "@/lib/razorpay/client";
import { BILLING_PLANS, tierForRazorpayPlanId, TOKEN_PACK_1M } from "@/lib/razorpay/plans";
import { PlanTier } from "@/types/chat";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const runtime = "nodejs";

const VerifySchema = z.object({
  mode: z.enum(["order", "subscription"]),
  razorpay_payment_id: z.string().min(1),
  razorpay_order_id: z.string().optional(),
  razorpay_subscription_id: z.string().optional(),
  razorpay_signature: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await checkRateLimit(ip, "billing");
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const supabase = await createServerSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: z.infer<typeof VerifySchema>;
  try {
    body = VerifySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid verification payload" }, { status: 400 });
  }

  // 1. Always verify Razorpay HMAC-SHA256 signature FIRST
  const isSubscription = body.mode === "subscription" && Boolean(body.razorpay_subscription_id);
  const validSignature = isSubscription
    ? verifyRazorpaySubscriptionSignature(
        body.razorpay_payment_id,
        body.razorpay_subscription_id!,
        body.razorpay_signature
      )
    : body.razorpay_order_id
    ? verifyRazorpayOrderSignature(
        body.razorpay_order_id,
        body.razorpay_payment_id,
        body.razorpay_signature
      )
    : false;

  if (!validSignature) {
    return NextResponse.json({ error: "Invalid Razorpay payment signature" }, { status: 400 });
  }

  const db = createAdminSupabase() ?? supabase;

  // 2. Look up existing razorpay_orders record
  let record: {
    id: string;
    item: string;
    status: string;
    razorpay_order_id?: string | null;
    razorpay_subscription_id?: string | null;
  } | null = null;

  if (isSubscription && body.razorpay_subscription_id) {
    const { data } = await db
      .from("razorpay_orders")
      .select("id, item, status, razorpay_order_id, razorpay_subscription_id")
      .eq("user_id", user.id)
      .eq("razorpay_subscription_id", body.razorpay_subscription_id)
      .maybeSingle();
    record = data;
  } else if (body.razorpay_order_id) {
    const { data } = await db
      .from("razorpay_orders")
      .select("id, item, status, razorpay_order_id, razorpay_subscription_id")
      .eq("user_id", user.id)
      .eq("razorpay_order_id", body.razorpay_order_id)
      .maybeSingle();
    record = data;
  }

  // 3. Fallback: recover verified order/subscription directly from Razorpay API if DB insert was skipped
  let verifiedItem: "pro" | "ultra" | "topup_1m" | null = record
    ? (record.item as "pro" | "ultra" | "topup_1m")
    : null;

  if (!record) {
    try {
      if (isSubscription && body.razorpay_subscription_id) {
        const liveSub = await fetchRazorpaySubscription(body.razorpay_subscription_id);
        if (liveSub.notes?.userId && liveSub.notes.userId !== user.id) {
          return NextResponse.json({ error: "Subscription does not belong to this account" }, { status: 403 });
        }
        const tier =
          (liveSub.notes?.planTier as PlanTier) || tierForRazorpayPlanId(liveSub.plan_id);
        verifiedItem = tier === "ultra" ? "ultra" : "pro";

        const { data: inserted } = await db
          .from("razorpay_orders")
          .upsert(
            {
              user_id: user.id,
              razorpay_subscription_id: body.razorpay_subscription_id,
              razorpay_payment_id: body.razorpay_payment_id,
              item: verifiedItem,
              amount_paise: BILLING_PLANS[verifiedItem].amountPaise,
              currency: "INR",
              status: "paid",
              updated_at: new Date().toISOString(),
            },
            { onConflict: "razorpay_subscription_id" }
          )
          .select("id, item, status, razorpay_order_id, razorpay_subscription_id")
          .maybeSingle();
        record = inserted;
      } else if (body.razorpay_order_id) {
        const liveOrder = await fetchRazorpayOrder(body.razorpay_order_id);
        if (liveOrder.notes?.userId && liveOrder.notes.userId !== user.id) {
          return NextResponse.json({ error: "Order does not belong to this account" }, { status: 403 });
        }
        const rawItem = liveOrder.notes?.item || liveOrder.notes?.planTier;
        if (rawItem === "topup_1m" || rawItem === "pro" || rawItem === "ultra") {
          verifiedItem = rawItem;
        } else if (liveOrder.amount === TOKEN_PACK_1M.amountPaise) {
          verifiedItem = "topup_1m";
        } else if (liveOrder.amount === BILLING_PLANS.ultra.amountPaise) {
          verifiedItem = "ultra";
        } else {
          verifiedItem = "pro";
        }

        const { data: inserted } = await db
          .from("razorpay_orders")
          .upsert(
            {
              user_id: user.id,
              razorpay_order_id: body.razorpay_order_id,
              razorpay_payment_id: body.razorpay_payment_id,
              item: verifiedItem,
              amount_paise: liveOrder.amount,
              currency: liveOrder.currency || "INR",
              status: "paid",
              updated_at: new Date().toISOString(),
            },
            { onConflict: "razorpay_order_id" }
          )
          .select("id, item, status, razorpay_order_id, razorpay_subscription_id")
          .maybeSingle();
        record = inserted;
      }
    } catch (err) {
      return NextResponse.json(
        { error: `Could not verify payment with Razorpay: ${(err as Error)?.message}` },
        { status: 502 }
      );
    }
  } else {
    if (record.status === "paid") {
      return NextResponse.json({ ok: true, alreadyProcessed: true, item: record.item });
    }

    const { data: updatedRows } = await db
      .from("razorpay_orders")
      .update({
        status: "paid",
        razorpay_payment_id: body.razorpay_payment_id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", record.id)
      .eq("status", "created")
      .select("id");

    if (!updatedRows || updatedRows.length === 0) {
      return NextResponse.json({ ok: true, alreadyProcessed: true, item: record.item });
    }
  }

  if (!verifiedItem) {
    return NextResponse.json({ error: "Unable to determine purchased item" }, { status: 400 });
  }

  // 4. Credit Bonus Tokens or Upgrade Plan in public.profiles
  if (verifiedItem === "topup_1m") {
    const { error: rpcErr } = await db.rpc("credit_bonus_tokens", {
      p_user_id: user.id,
      p_tokens: TOKEN_PACK_1M.tokens,
    });
    if (rpcErr) {
      // Fallback direct update if RPC wasn't created yet
      const { data: prof } = await db
        .from("profiles")
        .select("bonus_tokens")
        .eq("id", user.id)
        .single();
      await db
        .from("profiles")
        .update({
          bonus_tokens: (prof?.bonus_tokens ?? 0) + TOKEN_PACK_1M.tokens,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);
    }
  } else {
    const tier: PlanTier = verifiedItem;
    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await db
      .from("profiles")
      .update({
        plan_tier: tier,
        subscription_status: "active",
        razorpay_subscription_id: body.razorpay_subscription_id ?? undefined,
        daily_token_budget: BILLING_PLANS[tier].dailyTokenBudget,
        current_period_end: periodEnd,
        cancel_at_period_end: false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);
  }

  return NextResponse.json({ ok: true, item: verifiedItem });
}
