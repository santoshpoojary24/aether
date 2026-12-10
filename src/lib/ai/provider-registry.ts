import "server-only";
import { AIProvider, OpenAICompatProvider } from "@/types/chat";
import { getGeminiApiKey } from "./gemini-config";

export interface OpenAICompatProviderDef {
  id: OpenAICompatProvider;
  label: string;
  baseUrl: string;
  modelsUrl: string;
  authCheckUrl?: string;
  envVars: string[];
  extraHeaders?: Record<string, string>;
  /** Priority model IDs (raw API IDs) tested if present or when /models is unavailable */
  priorityModels: string[];
  maxProbes: number;
}

export const PROVIDER_LABELS: Record<AIProvider, string> = {
  google: "Google Gemini",
  cohere: "Cohere",
  nvidia: "NVIDIA NIM",
  openrouter: "OpenRouter",
  xkiro: "xKiro",
  agnes: "Agnes AI",
};

export const OPENAI_COMPAT_PROVIDERS: Record<OpenAICompatProvider, OpenAICompatProviderDef> = {
  cohere: {
    id: "cohere",
    label: "Cohere",
    baseUrl: process.env.COHERE_BASE_URL?.trim() || "https://api.cohere.ai/compatibility/v1",
    modelsUrl: "https://api.cohere.com/v1/models?endpoint=chat&page_size=100",
    envVars: ["COHERE_KEY", "COHERE_API_KEY", "CO_API_KEY"],
    priorityModels: [
      "command-a-vision-07-2025",
      "command-a-plus-05-2026",
      "command-a-03-2025",
      "command-a-reasoning-08-2025",
      "command-r-plus-08-2024",
      "command-r-08-2024",
    ],
    maxProbes: 7,
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    baseUrl: process.env.NVIDIA_BASE_URL?.trim() || "https://integrate.api.nvidia.com/v1",
    modelsUrl: `${process.env.NVIDIA_BASE_URL?.trim() || "https://integrate.api.nvidia.com/v1"}/models`,
    envVars: ["NVIDIA_KEY", "NVIDIA_API_KEY"],
    priorityModels: [
      "meta/llama-3.2-90b-vision-instruct",
      "meta/llama-3.2-11b-vision-instruct",
      "meta/llama-3.3-70b-instruct",
      "deepseek-ai/deepseek-r1",
      "qwen/qwen2.5-coder-32b-instruct",
      "nvidia/llama-3.1-nemotron-70b-instruct",
      "moonshotai/kimi-k3.1-pro",
    ],
    maxProbes: 8,
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: process.env.OPENROUTER_BASE_URL?.trim() || "https://openrouter.ai/api/v1",
    modelsUrl: `${process.env.OPENROUTER_BASE_URL?.trim() || "https://openrouter.ai/api/v1"}/models`,
    authCheckUrl: "https://openrouter.ai/api/v1/auth/key",
    envVars: ["OPENROUTER_KEY", "OPENROUTER_API_KEY"],
    extraHeaders: {
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://aetherrrai.vercel.app",
      "X-Title": "Aether AI",
    },
    priorityModels: [
      "openrouter/free",
      "google/gemma-4-31b:free",
      "google/gemma-4-26b-a4b:free",
      "nvidia/nemotron-3-ultra:free",
      "nvidia/nemotron-3.5-super-vl:free",
      "meta/muse-ember-1.1:free",
      "openai/gpt-4o-mini",
      "anthropic/claude-3.5-sonnet",
    ],
    maxProbes: 8,
  },
  xkiro: {
    id: "xkiro",
    label: "xKiro",
    baseUrl: process.env.XKIRO_BASE_URL?.trim() || "https://api.xkiro.com/v1",
    modelsUrl: `${process.env.XKIRO_BASE_URL?.trim() || "https://api.xkiro.com/v1"}/models`,
    envVars: ["XKIRO_KEY", "XKIRO_API_KEY"],
    priorityModels: [
      "openai/gpt-5.6-sol",
      "openai/gpt-5.6-terra",
      "anthropic/claude-opus-5.5",
      "anthropic/claude-sonnet-4.6",
      "openai/gpt-4o",
      "minimax/minimax-m3",
    ],
    maxProbes: 6,
  },
  agnes: {
    id: "agnes",
    label: "Agnes AI",
    baseUrl: process.env.AGNES_BASE_URL?.trim() || "https://apihub.agnes-ai.com/v1",
    modelsUrl: `${process.env.AGNES_BASE_URL?.trim() || "https://apihub.agnes-ai.com/v1"}/models`,
    envVars: ["AGNES_KEY", "AGNES_API_KEY"],
    priorityModels: [
      "agnes-3.0-flash",
      "agnes-2.5-flash",
      "agnes-2.5-pro",
      "agnes-2.0-flash",
    ],
    maxProbes: 5,
  },
};

export const ALL_PROVIDERS: AIProvider[] = [
  "google",
  "cohere",
  "nvidia",
  "openrouter",
  "xkiro",
  "agnes",
];

export function getProviderApiKey(provider: AIProvider): string | null {
  if (provider === "google") {
    return getGeminiApiKey();
  }
  const def = OPENAI_COMPAT_PROVIDERS[provider];
  for (const envName of def.envVars) {
    const val = process.env[envName]?.trim();
    if (val && val.length > 0) return val;
  }
  return null;
}

export function getAllProviderKeyStatus(): Record<AIProvider, boolean> {
  return {
    google: Boolean(getProviderApiKey("google")),
    cohere: Boolean(getProviderApiKey("cohere")),
    nvidia: Boolean(getProviderApiKey("nvidia")),
    openrouter: Boolean(getProviderApiKey("openrouter")),
    xkiro: Boolean(getProviderApiKey("xkiro")),
    agnes: Boolean(getProviderApiKey("agnes")),
  };
}
