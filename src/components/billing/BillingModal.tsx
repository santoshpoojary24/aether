"use client";

import { useEffect, useState } from "react";
import { CreditCard, Sparkles, Zap, Check, X, CheckCircle2 } from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { BILLING_PLANS, TOKEN_PACK_1M } from "@/lib/razorpay/plans";
import { PlanTier } from "@/types/chat";

interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount?: number;
  currency?: string;
  name: string;
  description: string;
  order_id?: string;
  subscription_id?: string;
  prefill?: { name?: string; email?: string };
  theme?: { color?: string };
  handler: (response: RazorpaySuccessPayload) => void;
  modal?: { ondismiss?: () => void };
}

interface RazorpayCheckoutInstance {
  open: () => void;
}

type RazorpayConstructor = new (options: RazorpayCheckoutOptions) => RazorpayCheckoutInstance;

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  const win = window as Window & { Razorpay?: RazorpayConstructor };
  if (win.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function BillingModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { billingStatus, loadBillingStatus } = useChatStore();
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    loadBillingStatus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, loadBillingStatus]);

  if (!open) return null;

  const currentTier: PlanTier = billingStatus?.planTier ?? "free";
  const used = billingStatus?.tokensUsedToday ?? 0;
  const budget = billingStatus?.dailyTokenBudget ?? BILLING_PLANS.free.dailyTokenBudget;
  const bonus = billingStatus?.bonusTokens ?? 0;
  const usagePct = Math.min(100, Math.round((used / Math.max(budget, 1)) * 100));

  const startRazorpayCheckout = async (item: "pro" | "ultra" | "topup_1m") => {
    setBusyItem(item);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not initialize Razorpay checkout.");
        setBusyItem(null);
        return;
      }

      const loaded = await loadRazorpayCheckoutScript();
      const win = window as Window & { Razorpay?: RazorpayConstructor };
      if (!loaded || !win.Razorpay) {
        setError("Failed to load Razorpay Checkout script. Check your network or CSP.");
        setBusyItem(null);
        return;
      }

      const options: RazorpayCheckoutOptions = {
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || "INR",
        name: data.name || "Aether AI",
        description: data.description || "Aether AI Upgrade",
        ...(data.mode === "subscription"
          ? { subscription_id: data.subscriptionId }
          : { order_id: data.orderId }),
        prefill: data.prefill,
        theme: { color: "#4F46E5" },
        handler: async (paymentResp) => {
          try {
            const verifyRes = await fetch("/api/billing/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                mode: data.mode,
                razorpay_payment_id: paymentResp.razorpay_payment_id,
                razorpay_order_id: paymentResp.razorpay_order_id,
                razorpay_subscription_id: paymentResp.razorpay_subscription_id,
                razorpay_signature: paymentResp.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              setError(verifyData.error || "Payment verification failed.");
            } else {
              setSuccessMsg("Payment verified! Your plan and token budget have been updated.");
              await loadBillingStatus();
            }
          } catch {
            setError("Network error verifying Razorpay payment.");
          } finally {
            setBusyItem(null);
          }
        },
        modal: {
          ondismiss: () => setBusyItem(null),
        },
      };

      const rzp = new win.Razorpay(options);
      rzp.open();
    } catch {
      setError("Network error launching Razorpay Checkout.");
      setBusyItem(null);
    }
  };

  const handleCancelSubscription = async () => {
    if (!window.confirm("Cancel your Razorpay subscription at the end of the current billing cycle?")) {
      return;
    }
    setBusyItem("cancel");
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/billing/cancel", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not cancel subscription.");
      } else {
        setSuccessMsg("Subscription scheduled to cancel at the end of the current billing cycle.");
        await loadBillingStatus();
      }
    } catch {
      setError("Network error canceling subscription.");
    } finally {
      setBusyItem(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-3xl glass-elevated p-6 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold tracking-tight text-2xl flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-aurora" /> Plan & Token Budget (Razorpay)
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              UPI, Cards & NetBanking via Razorpay with 24-hour token resets and rollover bonus packs.
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Token Usage Card */}
        <div className="p-4 rounded-2xl border border-black/10 dark:border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-aurora/15 text-aurora">
                {BILLING_PLANS[currentTier].name} Plan
              </span>
              {billingStatus?.subscriptionStatus === "active" && (
                <span className="text-xs text-emerald-600 dark:text-emerald-400">
                  Active
                  {billingStatus.currentPeriodEnd
                    ? ` · ${billingStatus.cancelAtPeriodEnd ? "Ends" : "Renews"} ${new Date(
                        billingStatus.currentPeriodEnd
                      ).toLocaleDateString()}`
                    : ""}
                </span>
              )}
            </div>

            {billingStatus?.hasActiveSubscription && !billingStatus.cancelAtPeriodEnd && (
              <button
                type="button"
                onClick={handleCancelSubscription}
                disabled={busyItem === "cancel"}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-red-500/50 hover:text-red-500 transition-colors"
              >
                {busyItem === "cancel" ? "Canceling..." : "Cancel Renewal"}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono">
              <span>
                Daily Budget: {used.toLocaleString()} / {budget.toLocaleString()} tokens
              </span>
              <span>{usagePct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                style={{ width: `${usagePct}%` }}
                className={`h-full rounded-full transition-all duration-500 ${
                  usagePct >= 90
                    ? "bg-red-500"
                    : "bg-gradient-to-r from-[#4F46E5] to-[#06B6D4]"
                }`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-aurora" />
              Bonus Token Reserve:{" "}
              <strong className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                {bonus.toLocaleString()}
              </strong>
            </span>
            {!billingStatus?.razorpayConfigured && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in .env.local to activate checkout
              </span>
            )}
          </div>
        </div>

        {successMsg && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-xs">
            {error}
          </div>
        )}

        {/* Subscription Tiers Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {(["free", "pro", "ultra"] as PlanTier[]).map((tierKey) => {
            const plan = BILLING_PLANS[tierKey];
            const isCurrent = currentTier === tierKey;
            return (
              <div
                key={tierKey}
                className={`p-4 rounded-2xl border flex flex-col justify-between space-y-4 ${
                  tierKey === "pro"
                    ? "border-aurora bg-aurora/[0.05]"
                    : "border-black/10 dark:border-white/10"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-semibold text-xl">{plan.name}</h3>
                    {tierKey === "pro" && (
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white font-semibold">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="text-lg font-semibold">{plan.priceLabel}</div>
                  <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-aurora shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {tierKey === "free" ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2 rounded-xl border border-black/10 dark:border-white/10 text-xs font-medium opacity-60"
                  >
                    {isCurrent ? "Current Plan" : "Base Tier"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isCurrent || busyItem !== null}
                    onClick={() => startRazorpayCheckout(tierKey)}
                    className={`w-full py-2 rounded-xl text-xs font-medium transition-colors ${
                      isCurrent
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-aurora hover:bg-aurora-hover text-white disabled:opacity-50"
                    }`}
                  >
                    {isCurrent
                      ? "Active Plan"
                      : busyItem === tierKey
                      ? "Opening Razorpay..."
                      : `Upgrade to ${plan.name}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* One-Time Bonus Token Boost Pack */}
        <div className="p-4 rounded-2xl border border-black/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-medium text-sm">
              <Sparkles className="w-4 h-4 text-aurora" />
              {TOKEN_PACK_1M.name} · {TOKEN_PACK_1M.priceLabel}
            </div>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              {TOKEN_PACK_1M.description}
            </p>
          </div>
          <button
            type="button"
            disabled={busyItem !== null}
            onClick={() => startRazorpayCheckout("topup_1m")}
            className="shrink-0 px-4 py-2 rounded-xl border border-aurora text-aurora hover:bg-aurora hover:text-white text-xs font-medium transition-colors disabled:opacity-50"
          >
            {busyItem === "topup_1m" ? "Opening Razorpay..." : "Buy 1M Tokens (₹499)"}
          </button>
        </div>
      </div>
    </div>
  );
}
