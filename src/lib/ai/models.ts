import { ModelConfig, WritingStyleId } from "@/types/chat";

/**
 * Curated metadata for active Google Gemini models (Dec 2026).
 * Only models verified as LIVE against your API key are shown in the UI.
 */
export const MODEL_CATALOG: ModelConfig[] = [
  {
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash Preview",
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "High-speed frontier multimodal reasoning & agentic coding",
    badge: "Latest",
    minPlan: "free",
    costPer1MInputUsd: 0.5,
    costPer1MOutputUsd: 3.0,
  },
  {
    id: "gemini-3.1-pro-preview",
    name: "Gemini 3.1 Pro Preview",
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Flagship reasoning, architecture & complex software engineering",
    badge: "Pro",
    minPlan: "pro",
    costPer1MInputUsd: 2.0,
    costPer1MOutputUsd: 12.0,
  },
  {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash-Lite",
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: false,
    supportsTools: true,
    description: "Ultra-fast, cost-efficient Gemini 3.1 model for instant replies",
    badge: "Fast",
    minPlan: "free",
    costPer1MInputUsd: 0.25,
    costPer1MOutputUsd: 1.5,
  },
  {
    id: "gemini-3-pro-preview",
    name: "Gemini 3 Pro Preview",
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "High-precision multimodal reasoning & long-horizon agentic tasks",
    badge: "Pro",
    minPlan: "pro",
    costPer1MInputUsd: 2.0,
    costPer1MOutputUsd: 12.0,
  },
  {
    id: "gemini-2.5-flash",
    name: "Gemini 2.5 Flash",
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Fast multimodal thinking model with 1M context window",
    badge: "GA",
    minPlan: "free",
    costPer1MInputUsd: 0.3,
    costPer1MOutputUsd: 2.5,
  },
  {
    id: "gemini-2.5-flash-lite",
    name: "Gemini 2.5 Flash-Lite",
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: false,
    supportsTools: true,
    description: "Lowest-cost, ultra-low latency Gemini 2.5 model",
    badge: "Fast",
    minPlan: "free",
    costPer1MInputUsd: 0.1,
    costPer1MOutputUsd: 0.4,
  },
  {
    id: "gemini-2.5-pro",
    name: "Gemini 2.5 Pro",
    provider: "google",
    contextWindow: 2_000_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Deep coding, STEM & 2M-context document analysis",
    badge: "Pro",
    minPlan: "pro",
    costPer1MInputUsd: 1.25,
    costPer1MOutputUsd: 10.0,
  },
];

export const WRITING_STYLES: Record<WritingStyleId, { label: string; instruction: string }> = {
  normal: {
    label: "Balanced",
    instruction: "Be clear, insightful, structured, and balanced in detail.",
  },
  concise: {
    label: "Concise",
    instruction: "Be remarkably brief and direct. Prioritize bullets and high signal-to-noise ratio.",
  },
  explanatory: {
    label: "Explanatory",
    instruction: "Teach concepts thoroughly with clear intuition, examples, and step-by-step structure.",
  },
  formal: {
    label: "Executive",
    instruction: "Use polished, executive-ready prose suitable for business deliverables.",
  },
  technical: {
    label: "Engineering",
    instruction: "Speak peer-to-peer as a principal engineer. Prioritize precision, edge cases, and clean code.",
  },
  custom: {
    label: "Custom",
    instruction: "",
  },
};

function prettifyModelName(modelId: string): string {
  return modelId
    .split("-")
    .map((part) => (part.length ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

/**
 * Looks up known model metadata, or synthesizes safe metadata for newly released
 * Gemini models discovered dynamically from Google's API.
 */
export function getModelConfig(modelId: string): ModelConfig {
  const known = MODEL_CATALOG.find((m) => m.id === modelId);
  if (known) return known;

  const lower = modelId.toLowerCase();
  const isPro = lower.includes("pro");
  const isLite = lower.includes("lite");

  return {
    id: modelId,
    name: prettifyModelName(modelId),
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: !isLite,
    supportsTools: true,
    description: "Live-verified Google Gemini model",
    badge: isPro ? "Pro" : isLite ? "Fast" : "Live",
    minPlan: isPro ? "pro" : "free",
    costPer1MInputUsd: isPro ? 2.0 : 0.3,
    costPer1MOutputUsd: isPro ? 12.0 : 2.5,
  };
}

export function estimateCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): number {
  const m = getModelConfig(modelId);
  return (
    (inputTokens / 1_000_000) * m.costPer1MInputUsd +
    (outputTokens / 1_000_000) * m.costPer1MOutputUsd
  );
}

export const USD_TO_INR_RATE = Number(process.env.NEXT_PUBLIC_USD_TO_INR_RATE) || 85;

export function estimateCostInr(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): number {
  return estimateCostUsd(modelId, inputTokens, outputTokens) * USD_TO_INR_RATE;
}

export function formatInr(amountInr: number): string {
  if (amountInr === 0) return "₹0.00";
  if (amountInr < 0.01) return `₹${amountInr.toFixed(4)}`;
  return `₹${amountInr.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
