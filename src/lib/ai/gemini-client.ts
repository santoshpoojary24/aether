import "server-only";
import { GoogleGenAI } from "@google/genai";
import { GeminiSurface } from "@/types/chat";
import { detectGeminiKeyMode, getGeminiApiKey } from "./gemini-config";

/**
 * Creates a configured `@google/genai` SDK client for either Google AI Studio
 * (Gemini Developer API, explicit `vertexai: false`) or Vertex AI Express Mode
 * (`vertexai: true` with API key).
 */
export function createGeminiClient(
  apiKey?: string | null,
  overrideSurface?: GeminiSurface
): { client: GoogleGenAI; surface: GeminiSurface } | null {
  const key = (apiKey ?? getGeminiApiKey() ?? "").trim();
  if (!key) return null;

  const detected = overrideSurface ?? detectGeminiKeyMode(key);
  const surface: GeminiSurface =
    detected === "vertex-express" ? "vertex-express" : "ai-studio";

  if (surface === "vertex-express") {
    return {
      client: new GoogleGenAI({
        vertexai: true,
        apiKey: key,
      }),
      surface,
    };
  }

  return {
    client: new GoogleGenAI({
      vertexai: false,
      apiKey: key,
    }),
    surface,
  };
}
