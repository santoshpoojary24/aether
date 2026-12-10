import { describe, it, expect } from "vitest";
import { canAccessPlan, BILLING_PLANS } from "@/lib/razorpay/plans";
import {
  estimateCostInr,
  estimateCostUsd,
  formatInr,
  MODEL_CATALOG,
  parseModelId,
  qualifyModelId,
  USD_TO_INR_RATE,
} from "@/lib/ai/models";

describe("Razorpay Plan Gating, Multi-Provider Routing & INR Cost Estimation", () => {
  it("enforces Free < Pro < Ultra plan hierarchy with INR pricing", () => {
    expect(canAccessPlan("free", "free")).toBe(true);
    expect(canAccessPlan("free", "pro")).toBe(false);
    expect(canAccessPlan("pro", "pro")).toBe(true);
    expect(canAccessPlan("pro", "ultra")).toBe(false);
    expect(canAccessPlan("ultra", "pro")).toBe(true);
    expect(BILLING_PLANS.pro.priceLabel).toContain("₹");
  });

  it("parses and qualifies multi-provider model IDs without collisions", () => {
    expect(parseModelId("gemini-2.5-flash")).toEqual({
      provider: "google",
      apiModelId: "gemini-2.5-flash",
    });
    expect(parseModelId("nvidia:meta/llama-3.3-70b-instruct")).toEqual({
      provider: "nvidia",
      apiModelId: "meta/llama-3.3-70b-instruct",
    });
    expect(parseModelId("openrouter:openrouter/free")).toEqual({
      provider: "openrouter",
      apiModelId: "openrouter/free",
    });
    expect(qualifyModelId("google", "gemini-2.5-flash")).toBe("gemini-2.5-flash");
    expect(qualifyModelId("agnes", "agnes-2.5-flash")).toBe("agnes:agnes-2.5-flash");
  });

  it("includes curated multi-provider models and formats INR costs accurately", () => {
    const providers = new Set(MODEL_CATALOG.map((m) => m.provider));
    expect(providers.has("google")).toBe(true);
    expect(providers.has("cohere")).toBe(true);
    expect(providers.has("nvidia")).toBe(true);
    expect(providers.has("openrouter")).toBe(true);
    expect(providers.has("agnes")).toBe(true);

    const usd = estimateCostUsd("gemini-2.5-pro", 1_000_000, 1_000_000);
    const inr = estimateCostInr("gemini-2.5-pro", 1_000_000, 1_000_000);
    expect(usd).toBeCloseTo(11.25);
    expect(inr).toBeCloseTo(11.25 * USD_TO_INR_RATE);
    expect(formatInr(inr)).toContain("₹");
    expect(formatInr(0)).toBe("₹0.00");
  });
});
