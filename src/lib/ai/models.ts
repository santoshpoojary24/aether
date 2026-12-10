import { AIProvider, ModelConfig, WritingStyleId } from "@/types/chat";

export const PROVIDER_DISPLAY_NAMES: Record<AIProvider, string> = {
  google: "Google Gemini",
  cohere: "Cohere",
  nvidia: "NVIDIA NIM",
  openrouter: "OpenRouter",
  xkiro: "xKiro",
  agnes: "Agnes AI",
};

const KNOWN_PREFIXES: AIProvider[] = [
  "google",
  "cohere",
  "nvidia",
  "openrouter",
  "xkiro",
  "agnes",
];

/**
 * Splits a qualified model ID into its provider and raw upstream API model ID.
 * Examples:
 *  - "gemini-2.5-flash"             -> { provider: "google", apiModelId: "gemini-2.5-flash" }
 *  - "nvidia:meta/llama-3.3-70b-instruct" -> { provider: "nvidia", apiModelId: "meta/llama-3.3-70b-instruct" }
 *  - "openrouter:openrouter/free"   -> { provider: "openrouter", apiModelId: "openrouter/free" }
 */
export function parseModelId(qualifiedId: string): {
  provider: AIProvider;
  apiModelId: string;
} {
  const idx = qualifiedId.indexOf(":");
  if (idx > 0) {
    const prefix = qualifiedId.slice(0, idx) as AIProvider;
    const rest = qualifiedId.slice(idx + 1);
    if (KNOWN_PREFIXES.includes(prefix) && rest.length > 0) {
      return { provider: prefix, apiModelId: rest };
    }
  }
  return { provider: "google", apiModelId: qualifiedId };
}

export function qualifyModelId(provider: AIProvider, apiModelId: string): string {
  if (provider === "google") return apiModelId;
  return `${provider}:${apiModelId}`;
}

/**
 * Curated metadata for Google Gemini and multi-provider models.
 * Only models verified as LIVE against your configured API keys are shown in the UI.
 */
export const MODEL_CATALOG: ModelConfig[] = [
  // --- Google Gemini ---
  {
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash Preview",
    provider: "google",
    contextWindow: 1_000_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Fast multimodal knowledge, research & real-time Google Search answers",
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
    description: "Deep analytical reasoning, research synthesis & complex topic breakdowns",
    badge: "Pro",
    minPlan: "free",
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
    description: "High-precision research, visual analysis & comprehensive explanations",
    badge: "Pro",
    minPlan: "free",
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
    description: "Fast multimodal thinking model with 1M context & Search grounding",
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
    description: "Deep science, history, math & 2M-context document understanding",
    badge: "Pro",
    minPlan: "free",
    costPer1MInputUsd: 1.25,
    costPer1MOutputUsd: 10.0,
  },

  // --- Cohere ---
  {
    id: "cohere:command-a-vision-07-2025",
    name: "Cohere Command A Vision",
    provider: "cohere",
    contextWindow: 128_000,
    supportsVision: true,
    supportsThinking: false,
    supportsTools: false,
    description: "Cohere multimodal vision model for reading images, charts, tables & OCR",
    badge: "Vision",
    minPlan: "free",
    costPer1MInputUsd: 2.5,
    costPer1MOutputUsd: 10.0,
  },
  {
    id: "cohere:command-a-plus-05-2026",
    name: "Cohere Command A+",
    provider: "cohere",
    contextWindow: 256_000,
    supportsVision: false,
    supportsThinking: true,
    supportsTools: true,
    description: "Cohere flagship Command A+ for enterprise RAG, tools & multilingual chat",
    badge: "Cohere",
    minPlan: "free",
    costPer1MInputUsd: 2.5,
    costPer1MOutputUsd: 10.0,
  },
  {
    id: "cohere:command-a-03-2025",
    name: "Cohere Command A",
    provider: "cohere",
    contextWindow: 256_000,
    supportsVision: false,
    supportsThinking: false,
    supportsTools: true,
    description: "High-speed Cohere Command A optimized for agentic & RAG tasks",
    badge: "Cohere",
    minPlan: "free",
    costPer1MInputUsd: 2.5,
    costPer1MOutputUsd: 10.0,
  },
  {
    id: "cohere:command-r-plus-08-2024",
    name: "Cohere Command R+",
    provider: "cohere",
    contextWindow: 128_000,
    supportsVision: false,
    supportsThinking: false,
    supportsTools: true,
    description: "Reliable Cohere Command R+ for multi-step tool use",
    badge: "Cohere",
    minPlan: "free",
    costPer1MInputUsd: 2.5,
    costPer1MOutputUsd: 10.0,
  },
  {
    id: "cohere:command-r-08-2024",
    name: "Cohere Command R",
    provider: "cohere",
    contextWindow: 128_000,
    supportsVision: false,
    supportsThinking: false,
    supportsTools: true,
    description: "Balanced Cohere model for fast conversational & RAG workflows",
    badge: "Cohere",
    minPlan: "free",
    costPer1MInputUsd: 0.15,
    costPer1MOutputUsd: 0.6,
  },

  // --- NVIDIA NIM ---
  {
    id: "nvidia:meta/llama-3.2-90b-vision-instruct",
    name: "Llama 3.2 90B Vision (NVIDIA)",
    provider: "nvidia",
    contextWindow: 128_000,
    supportsVision: true,
    supportsThinking: false,
    supportsTools: false,
    description: "Multimodal Llama 3.2 90B Vision model on NVIDIA NIM for image understanding",
    badge: "Vision",
    minPlan: "free",
    costPer1MInputUsd: 0.4,
    costPer1MOutputUsd: 0.6,
  },
  {
    id: "nvidia:meta/llama-3.2-11b-vision-instruct",
    name: "Llama 3.2 11B Vision (NVIDIA)",
    provider: "nvidia",
    contextWindow: 128_000,
    supportsVision: true,
    supportsThinking: false,
    supportsTools: false,
    description: "Fast multimodal Llama 3.2 11B Vision model on NVIDIA NIM",
    badge: "Vision",
    minPlan: "free",
    costPer1MInputUsd: 0.15,
    costPer1MOutputUsd: 0.3,
  },
  {
    id: "nvidia:meta/llama-3.3-70b-instruct",
    name: "Llama 3.3 70B (NVIDIA)",
    provider: "nvidia",
    contextWindow: 128_000,
    supportsVision: false,
    supportsThinking: false,
    supportsTools: true,
    description: "Fast hosted Meta Llama 3.3 70B on NVIDIA NIM infrastructure",
    badge: "NVIDIA",
    minPlan: "free",
    costPer1MInputUsd: 0.4,
    costPer1MOutputUsd: 0.6,
  },
  {
    id: "nvidia:deepseek-ai/deepseek-r1",
    name: "DeepSeek R1 (NVIDIA)",
    provider: "nvidia",
    contextWindow: 128_000,
    supportsVision: false,
    supportsThinking: true,
    supportsTools: false,
    description: "Chain-of-thought reasoning model served on NVIDIA NIM",
    badge: "Reasoning",
    minPlan: "free",
    costPer1MInputUsd: 0.55,
    costPer1MOutputUsd: 2.19,
  },
  {
    id: "nvidia:qwen/qwen2.5-coder-32b-instruct",
    name: "Qwen 2.5 Coder 32B (NVIDIA)",
    provider: "nvidia",
    contextWindow: 128_000,
    supportsVision: false,
    supportsThinking: false,
    supportsTools: true,
    description: "Structured technical & analytical knowledge model on NVIDIA NIM",
    badge: "Code",
    minPlan: "free",
    costPer1MInputUsd: 0.2,
    costPer1MOutputUsd: 0.4,
  },
  {
    id: "nvidia:moonshotai/kimi-k3.1-pro",
    name: "Kimi K3.1 Pro (NVIDIA)",
    provider: "nvidia",
    contextWindow: 1_000_000,
    supportsVision: false,
    supportsThinking: true,
    supportsTools: true,
    description: "Long-context 1M knowledge & research reasoning model on NVIDIA NIM",
    badge: "NVIDIA",
    minPlan: "free",
    costPer1MInputUsd: 0.5,
    costPer1MOutputUsd: 1.5,
  },

  // --- OpenRouter ---
  {
    id: "openrouter:openrouter/free",
    name: "OpenRouter Free Auto",
    provider: "openrouter",
    contextWindow: 200_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Smart router selecting the best live free model on OpenRouter",
    badge: "Free",
    minPlan: "free",
    costPer1MInputUsd: 0,
    costPer1MOutputUsd: 0,
  },
  {
    id: "openrouter:google/gemma-4-31b:free",
    name: "Gemma 4 31B (OpenRouter)",
    provider: "openrouter",
    contextWindow: 256_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Google Gemma 4 31B multimodal reasoning model via OpenRouter",
    badge: "Free",
    minPlan: "free",
    costPer1MInputUsd: 0,
    costPer1MOutputUsd: 0,
  },
  {
    id: "openrouter:nvidia/nemotron-3-ultra:free",
    name: "Nemotron 3 Ultra (OpenRouter)",
    provider: "openrouter",
    contextWindow: 1_000_000,
    supportsVision: false,
    supportsThinking: true,
    supportsTools: true,
    description: "NVIDIA Nemotron 3 Ultra 1M-context free model via OpenRouter",
    badge: "Free",
    minPlan: "free",
    costPer1MInputUsd: 0,
    costPer1MOutputUsd: 0,
  },

  // --- Agnes AI ---
  {
    id: "agnes:agnes-3.0-flash",
    name: "Agnes 3.0 Flash",
    provider: "agnes",
    contextWindow: 512_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Latest Agnes 3.0 multimodal model for fast knowledge & visual Q&A",
    badge: "Agnes",
    minPlan: "free",
    costPer1MInputUsd: 0.2,
    costPer1MOutputUsd: 0.5,
  },
  {
    id: "agnes:agnes-2.5-flash",
    name: "Agnes 2.5 Flash",
    provider: "agnes",
    contextWindow: 512_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Fast multimodal Agnes AI model for everyday knowledge & visual Q&A",
    badge: "Agnes",
    minPlan: "free",
    costPer1MInputUsd: 0.2,
    costPer1MOutputUsd: 0.5,
  },
  {
    id: "agnes:agnes-2.5-pro",
    name: "Agnes 2.5 Pro",
    provider: "agnes",
    contextWindow: 512_000,
    supportsVision: true,
    supportsThinking: true,
    supportsTools: true,
    description: "Flagship Agnes AI model for deep scientific reasoning & research",
    badge: "Agnes Pro",
    minPlan: "free",
    costPer1MInputUsd: 0.45,
    costPer1MOutputUsd: 0.9,
  },
  {
    id: "agnes:agnes-2.0-flash",
    name: "Agnes 2.0 Flash",
    provider: "agnes",
    contextWindow: 512_000,
    supportsVision: true,
    supportsThinking: false,
    supportsTools: true,
    description: "Low-latency Agnes AI chat and vision model",
    badge: "Agnes",
    minPlan: "free",
    costPer1MInputUsd: 0.15,
    costPer1MOutputUsd: 0.4,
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
    label: "Deep Research",
    instruction: "Provide thorough, evidence-based analytical answers with clear structure, key facts, and helpful nuance.",
  },
  custom: {
    label: "Custom",
    instruction: "",
  },
};

function prettifyModelName(rawModelId: string, provider: AIProvider): string {
  const shortId = rawModelId.includes("/") ? rawModelId.split("/").slice(1).join("/") : rawModelId;
  const cleaned = shortId
    .replace(/:free$/i, "")
    .split(/[-_]+/)
    .map((part) => (part.length ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");

  if (provider === "google") return cleaned;
  const suffix = rawModelId.toLowerCase().endsWith(":free") ? " (Free)" : "";
  return `${cleaned}${suffix}`;
}

/**
 * Looks up curated metadata or synthesizes safe metadata for any live-discovered
 * model across Google Gemini, Cohere, NVIDIA NIM, OpenRouter, xKiro, or Agnes AI.
 */
export function getModelConfig(qualifiedId: string): ModelConfig {
  const known = MODEL_CATALOG.find((m) => m.id === qualifiedId);
  if (known) return known;

  const { provider, apiModelId } = parseModelId(qualifiedId);
  const lower = apiModelId.toLowerCase();
  const isFree = lower.endsWith(":free") || apiModelId === "openrouter/free";
  const isReasoning = /(r1|reason|think|pro|opus|ultra)/i.test(lower);
  const isVision =
    provider === "google" ||
    provider === "agnes" ||
    /(vision|vl|omni|4o|claude|opus|sonnet|gemma-4|gemma-3|gemini|pixtral|gpt-5|sol|terra)/i.test(lower);

  const badgeMap: Record<AIProvider, string> = {
    google: lower.includes("pro") ? "Pro" : lower.includes("lite") ? "Fast" : "Gemini",
    cohere: "Cohere",
    nvidia: "NVIDIA",
    openrouter: isFree ? "Free" : "OpenRouter",
    xkiro: "xKiro",
    agnes: "Agnes",
  };

  return {
    id: qualifiedId,
    name: prettifyModelName(apiModelId, provider),
    provider,
    contextWindow: provider === "google" ? 1_000_000 : 128_000,
    supportsVision: isVision,
    supportsThinking: isReasoning,
    supportsTools: !lower.includes("deepseek-r1"),
    description: `Live-verified ${PROVIDER_DISPLAY_NAMES[provider]} model (${apiModelId})`,
    badge: badgeMap[provider],
    minPlan: "free",
    costPer1MInputUsd: isFree ? 0 : lower.includes("pro") || lower.includes("opus") ? 1.5 : 0.35,
    costPer1MOutputUsd: isFree ? 0 : lower.includes("pro") || lower.includes("opus") ? 6.0 : 1.2,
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
