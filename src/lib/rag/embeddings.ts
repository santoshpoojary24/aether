import "server-only";
import { createGeminiClient } from "@/lib/ai/gemini-client";
import { getGeminiApiKey } from "@/lib/ai/gemini-config";
import { getVerifiedSurface } from "@/lib/ai/gemini-probe";

export async function generateEmbedding(text: string): Promise<number[] | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const surface = await getVerifiedSurface();
  const sdk = createGeminiClient(apiKey, surface);
  if (!sdk) return null;

  const clipped = text.slice(0, 8000);
  try {
    const res = await sdk.client.models.embedContent({
      model: "text-embedding-004",
      contents: clipped,
    });
    return res.embeddings?.[0]?.values ?? null;
  } catch {
    return null;
  }
}
