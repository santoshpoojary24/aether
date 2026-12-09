import { PlanTier } from "@/types/chat";

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  priceLabel: string;
  amountPaise: number;
  dailyTokenBudget: number;
  maxMcpServers: number;
  features: string[];
  envPlanKey?: string;
}

export const BILLING_PLANS: Record<PlanTier, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    priceLabel: "₹0 / mo",
    amountPaise: 0,
    dailyTokenBudget: 250_000,
    maxMcpServers: 1,
    features: [
      "250K tokens / day (resets every 24h)",
      "Gemini 2.5 Flash, 2.5 Flash-Lite & 2.0 Flash",
      "1 MCP server connection with HITL approval",
      "HTML, SVG, React & Mermaid Artifacts + Python Sandbox",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceLabel: "₹999 / mo",
    amountPaise: 99_900,
    dailyTokenBudget: 3_000_000,
    maxMcpServers: 10,
    envPlanKey: "RAZORPAY_PLAN_PRO_MONTHLY",
    features: [
      "3M tokens / day + priority throughput",
      "Unlocks Gemini 2.5 Pro (2M context) & Gemini 3 Flash",
      "Up to 10 MCP servers with multi-step tool calling",
      "Unlimited Projects, Supabase pgvector RAG & Analytics",
    ],
  },
  ultra: {
    id: "ultra",
    name: "Ultra",
    priceLabel: "₹2,999 / mo",
    amountPaise: 299_900,
    dailyTokenBudget: 15_000_000,
    maxMcpServers: 50,
    envPlanKey: "RAZORPAY_PLAN_ULTRA_MONTHLY",
    features: [
      "15M tokens / day for heavy engineering & teams",
      "All Gemini flagship reasoning models & Live Voice/Camera",
      "Up to 50 MCP server connections",
      "Highest rate limits & full token cost telemetry",
    ],
  },
};

export const TOKEN_PACK_1M = {
  id: "topup_1m" as const,
  name: "1M Bonus Tokens",
  priceLabel: "₹499 one-time",
  amountPaise: 49_900,
  currency: "INR",
  tokens: 1_000_000,
  description: "Never expires. Automatically consumed if your daily plan budget runs out.",
};

export const PLAN_RANK: Record<PlanTier, number> = {
  free: 0,
  pro: 1,
  ultra: 2,
};

export function canAccessPlan(userPlan: PlanTier, requiredPlan: PlanTier): boolean {
  return (PLAN_RANK[userPlan] ?? 0) >= (PLAN_RANK[requiredPlan] ?? 0);
}

export function razorpayPlanIdForTier(plan: PlanTier): string | null {
  if (plan === "pro") return process.env.RAZORPAY_PLAN_PRO_MONTHLY?.trim() || null;
  if (plan === "ultra") return process.env.RAZORPAY_PLAN_ULTRA_MONTHLY?.trim() || null;
  return null;
}

export function tierForRazorpayPlanId(planId?: string | null): PlanTier {
  if (!planId) return "free";
  if (planId === process.env.RAZORPAY_PLAN_ULTRA_MONTHLY?.trim()) return "ultra";
  if (planId === process.env.RAZORPAY_PLAN_PRO_MONTHLY?.trim()) return "pro";
  return "free";
}
