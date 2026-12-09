import { NextRequest, NextResponse } from "next/server";
import {
  fetchRazorpaySubscription,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay/client";
import { createAdminSupabase } from "@/lib/supabase/admin";
import {
  BILLING_PLANS,
  tierForRazorpayPlanId,
  TOKEN_PACK_1M,
} from "@/lib/razorpay/plans";
import { logEvent } from "@/lib/observability/logger";
import { PlanTier } from "@/types/chat";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const runtime = "nodejs";

interface RazorpayWebhookPayload {
  event: string;
  payload?: {
    payment?: {
      entity?: {
        id: string;
        order_id?: string;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id: string;
        notes?: Record<string, string>;
      };
    };
    subscription?: {
      entity?: {
        id: string;
        plan_id?: string;
        status?: string;
        current_end?: number;
        notes?: Record<string, string>;
      };
    };
  };
}

export async function POST(req: NextRequest) {
  const admin = createAdminSupabase();
  if (!admin || !process.env.RAZORPAY_WEBHOOK_SECRET) {
    return NextResponse.json(
      { error: "Razorpay webhook secret or Supabase admin client not configured" },
      { status: 503 }
    );
  }

  const signature = req.headers.get("x-razorpay-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing x-razorpay-signature header" }, { status: 400 });
  }

  // CRITICAL: Read raw text bytes before verifying HMAC-SHA256 signature
  const rawBody = await req.text();
  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    logEvent("warn", "razorpay_signature_invalid");
    return NextResponse.json({ error: "Invalid Razorpay webhook signature" }, { status: 400 });
  }

  let data: RazorpayWebhookPayload;
  try {
    data = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }

  // Idempotency check using Razorpay's unique x-razorpay-event-id header
  const eventId =
    req.headers.get("x-razorpay-event-id") ||
    `${data.event}:${data.payload?.payment?.entity?.id || data.payload?.subscription?.entity?.id || Date.now()}`;

  const { error: dedupeErr } = await admin.from("razorpay_webhook_events").insert({
    event_id: eventId,
    event_type: data.event,
  });

  if (dedupeErr) {
    if (dedupeErr.code === "23505") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    return NextResponse.json({ error: "Dedupe storage error" }, { status: 500 });
  }

  try {
    switch (data.event) {
      case "order.paid":
      case "payment.captured": {
        const orderId =
          data.payload?.order?.entity?.id || data.payload?.payment?.entity?.order_id;
        const paymentId = data.payload?.payment?.entity?.id;
        if (!orderId) break;

        const { data: orderRow } = await admin
          .from("razorpay_orders")
          .select("*")
          .eq("razorpay_order_id", orderId)
          .eq("status", "created")
          .single();

        if (!orderRow) break;

        const { data: marked } = await admin
          .from("razorpay_orders")
          .update({
            status: "paid",
            razorpay_payment_id: paymentId ?? null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", orderRow.id)
          .eq("status", "created")
          .select("id");

        if (!marked?.length) break;

        if (orderRow.item === "topup_1m") {
          await admin.rpc("credit_bonus_tokens", {
            p_user_id: orderRow.user_id,
            p_tokens: TOKEN_PACK_1M.tokens,
          });
          logEvent("info", "razorpay_bonus_tokens_credited", { userId: orderRow.user_id });
        } else {
          const tier = orderRow.item as PlanTier;
          await admin
            .from("profiles")
            .update({
              plan_tier: tier,
              subscription_status: "active",
              daily_token_budget: BILLING_PLANS[tier].dailyTokenBudget,
              current_period_end: new Date(
                Date.now() + 30 * 24 * 60 * 60 * 1000
              ).toISOString(),
              cancel_at_period_end: false,
              updated_at: new Date().toISOString(),
            })
            .eq("id", orderRow.user_id);
        }
        break;
      }

      case "subscription.authenticated":
      case "subscription.activated":
      case "subscription.charged":
      case "subscription.pending":
      case "subscription.halted":
      case "subscription.cancelled":
      case "subscription.completed": {
        const subEntity = data.payload?.subscription?.entity;
        if (!subEntity?.id) break;

        // Fetch live canonical state directly from Razorpay API
        const liveSub = await fetchRazorpaySubscription(subEntity.id);
        const activeStatuses = new Set(["active", "authenticated"]);
        const planTier: PlanTier = activeStatuses.has(liveSub.status)
          ? (liveSub.notes?.planTier as PlanTier) || tierForRazorpayPlanId(liveSub.plan_id)
          : "free";
        const userId = liveSub.notes?.userId;

        const updatePayload = {
          razorpay_subscription_id: liveSub.id,
          plan_tier: planTier,
          subscription_status: liveSub.status,
          daily_token_budget: BILLING_PLANS[planTier].dailyTokenBudget,
          current_period_end: liveSub.current_end
            ? new Date(liveSub.current_end * 1000).toISOString()
            : null,
          cancel_at_period_end: liveSub.status === "cancelled",
          updated_at: new Date().toISOString(),
        };

        if (userId) {
          await admin.from("profiles").update(updatePayload).eq("id", userId);
        } else {
          await admin
            .from("profiles")
            .update(updatePayload)
            .eq("razorpay_subscription_id", liveSub.id);
        }
        break;
      }

      case "payment.failed": {
        const orderId = data.payload?.payment?.entity?.order_id;
        if (orderId) {
          await admin
            .from("razorpay_orders")
            .update({ status: "failed", updated_at: new Date().toISOString() })
            .eq("razorpay_order_id", orderId)
            .eq("status", "created");
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    await admin.from("razorpay_webhook_events").delete().eq("event_id", eventId);
    logEvent("error", "razorpay_webhook_failed", { eventId, error: String(err) });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
