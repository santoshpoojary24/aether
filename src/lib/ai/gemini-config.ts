import { GeminiKeyMode, GeminiSurface } from "@/types/chat";

export interface GeminiEndpointTarget {
  url: string;
  headers: Record<string, string>;
  mode: GeminiSurface;
}

export function getGeminiApiKey(): string | null {
  const raw =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    "";
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Initial surface hint based on key prefix.
 * Note: Google issues "AQ." keys for BOTH Vertex AI Express Mode and newer AI Studio
 * workspaces, so live probing (gemini-probe.ts) tests both surfaces automatically!
 */
export function detectGeminiKeyMode(apiKey?: string | null): GeminiKeyMode {
  const key = (apiKey ?? "").trim();
  if (!key) return "missing";
  if (process.env.GEMINI_SURFACE === "ai-studio") return "ai-studio";
  if (process.env.GEMINI_SURFACE === "vertex-express") return "vertex-express";
  if (key.startsWith("AQ.") || process.env.GEMINI_USE_VERTEX_EXPRESS === "true") {
    return "vertex-express";
  }
  return "ai-studio";
}

export function buildGeminiEndpointForSurface(
  modelId: string,
  action: "generateContent" | "streamGenerateContent",
  apiKey: string,
  surface: GeminiSurface
): GeminiEndpointTarget {
  const sseSuffix = action === "streamGenerateContent" ? "?alt=sse" : "";

  if (surface === "vertex-express") {
    const project = process.env.GOOGLE_CLOUD_PROJECT?.trim();
    const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || "global";

    const basePath = project
      ? `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(modelId)}:${action}`
      : `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(modelId)}:${action}`;

    return {
      url: `${basePath}${sseSuffix}`,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      mode: "vertex-express",
    };
  }

  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:${action}${sseSuffix}`,
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    mode: "ai-studio",
  };
}

export function buildGeminiEndpoint(
  modelId: string,
  action: "generateContent" | "streamGenerateContent",
  apiKey: string,
  overrideSurface?: GeminiSurface
): GeminiEndpointTarget {
  const mode = overrideSurface ?? detectGeminiKeyMode(apiKey);
  const surface: GeminiSurface = mode === "vertex-express" ? "vertex-express" : "ai-studio";
  return buildGeminiEndpointForSurface(modelId, action, apiKey, surface);
}
