import { describe, it, expect } from "vitest";
import { canAccessPlan, BILLING_PLANS } from "@/lib/razorpay/plans";
import { estimateCostInr, estimateCostUsd, formatInr, MODEL_CATALOG, USD_TO_INR_RATE } from "@/lib/ai/models";

describe("Razorpay Subscription Plan Gating & INR Cost Estimation", () => {
  it("enforces Free < Pro < Ultra plan hierarchy with INR pricing", () => {
    expect(canAccessPlan("free", "free")).toBe(true);
    expect(canAccessPlan("free", "pro")).toBe(false);
    expect(canAccessPlan("pro", "pro")).toBe(true);
    expect(canAccessPlan("pro", "ultra")).toBe(false);
    expect(canAccessPlan("ultra", "pro")).toBe(true);
    expect(BILLING_PLANS.pro.priceLabel).toContain("₹");
  });

  it("contains only Google Gemini models and formats INR costs accurately", () => {
    expect(MODEL_CATALOG.every((m) => m.provider === "google")).toBe(true);
    const usd = estimateCostUsd("gemini-2.5-pro", 1_000_000, 1_000_000);
    const inr = estimateCostInr("gemini-2.5-pro", 1_000_000, 1_000_000);
    expect(usd).toBeCloseTo(11.25);
    expect(inr).toBeCloseTo(11.25 * USD_TO_INR_RATE);
    expect(formatInr(inr)).toContain("₹");
    expect(formatInr(0)).toBe("₹0.00");
  });
});
