import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  createRazorpayOrder,
  createRazorpaySubscription,
  getRazorpayPublicKeyId,
  isRazorpayConfigured,
} from "@/lib/razorpay/client";
import {
  BILLING_PLANS,
  razorpayPlanIdForTier,
  TOKEN_PACK_1M,
} from "@/lib/razorpay/plans";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const runtime = "nodejs";

const CheckoutSchema = z.object({
  item: z.enum(["pro", "ultra", "topup_1m"]),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await checkRateLimit(ip, "billing");
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please try again shortly." },
      { status: 429 }
    );
  }

  if (!isRazorpayConfigured()) {
    return NextResponse.json(
      { error: "Razorpay is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.local." },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase Auth is required for billing." }, { status: 503 });
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to upgrade or purchase tokens." }, { status: 401 });
  }

  let parsed: z.infer<typeof CheckoutSchema>;
  try {
    parsed = CheckoutSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid checkout item" }, { status: 400 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", user.id)
    .single();

  const db = createAdminSupabase() ?? supabase;
  const keyId = getRazorpayPublicKeyId()!;
  const prefill = {
    name: profile?.full_name || "",
    email: user.email || profile?.email || "",
  };

  try {
    if (parsed.item === "topup_1m") {
      const order = await createRazorpayOrder({
        amountPaise: TOKEN_PACK_1M.amountPaise,
        currency: TOKEN_PACK_1M.currency,
        receipt: `aether_${user.id.slice(0, 8)}_${Date.now()}`,
        notes: {
          userId: user.id,
          item: "topup_1m",
          bonusTokens: String(TOKEN_PACK_1M.tokens),
        },
      });

      const { error: insErr } = await db.from("razorpay_orders").insert({
        user_id: user.id,
        razorpay_order_id: order.id,
        item: "topup_1m",
        amount_paise: TOKEN_PACK_1M.amountPaise,
        currency: TOKEN_PACK_1M.currency,
        status: "created",
      });
      if (insErr) console.error("[Razorpay checkout] razorpay_orders insert warning:", insErr.message);

      return NextResponse.json({
        mode: "order",
        keyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        name: "Aether AI",
        description: TOKEN_PACK_1M.name,
        prefill,
      });
    }

    const planDef = BILLING_PLANS[parsed.item];
    const razorpayPlanId = razorpayPlanIdForTier(parsed.item);

    // If Razorpay Plan ID is set, create a true recurring subscription;
    // otherwise fall back cleanly to a 30-day Razorpay Order so test keys work immediately!
    if (razorpayPlanId) {
      const sub = await createRazorpaySubscription({
        planId: razorpayPlanId,
        notes: {
          userId: user.id,
          planTier: parsed.item,
        },
      });

      const { error: insErr } = await db.from("razorpay_orders").insert({
        user_id: user.id,
        razorpay_subscription_id: sub.id,
        item: parsed.item,
        amount_paise: planDef.amountPaise,
        currency: "INR",
        status: "created",
      });
      if (insErr) console.error("[Razorpay checkout] razorpay_orders insert warning:", insErr.message);

      return NextResponse.json({
        mode: "subscription",
        keyId,
        subscriptionId: sub.id,
        amount: planDef.amountPaise,
        currency: "INR",
        name: "Aether AI",
        description: `${planDef.name} Monthly Subscription`,
        prefill,
      });
    }

    const order = await createRazorpayOrder({
      amountPaise: planDef.amountPaise,
      currency: "INR",
      receipt: `plan_${parsed.item}_${Date.now()}`,
      notes: {
        userId: user.id,
        item: parsed.item,
        planTier: parsed.item,
      },
    });

    const { error: planInsErr } = await db.from("razorpay_orders").insert({
      user_id: user.id,
      razorpay_order_id: order.id,
      item: parsed.item,
      amount_paise: planDef.amountPaise,
      currency: "INR",
      status: "created",
    });
    if (planInsErr) console.error("[Razorpay checkout] razorpay_orders insert warning:", planInsErr.message);

    return NextResponse.json({
      mode: "order",
      keyId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      name: "Aether AI",
      description: `${planDef.name} Plan (30-Day Pass)`,
      prefill,
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message || "Failed to initialize Razorpay checkout" },
      { status: 502 }
    );
  }
}
