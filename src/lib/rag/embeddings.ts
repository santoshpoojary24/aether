import "server-only";
import { createGeminiClient } from "@/lib/ai/gemini-client";
import { getVerifiedGeminiConnection } from "@/lib/ai/gemini-probe";

const EMBEDDING_MODELS = ["gemini-embedding-001", "text-embedding-004"] as const;

export async function generateEmbedding(text: string): Promise<number[] | null> {
  const conn = await getVerifiedGeminiConnection();
  if (!conn.apiKey) return null;

  const sdk = createGeminiClient(conn.apiKey, conn.surface);
  if (!sdk) return null;

  const clipped = text.slice(0, 8000);
  for (const model of EMBEDDING_MODELS) {
    try {
      const res = await sdk.client.models.embedContent({
        model,
        contents: clipped,
        config: { outputDimensionality: 768 },
      });
      const values = res.embeddings?.[0]?.values;
      if (Array.isArray(values) && values.length === 768) {
        return values;
      }
    } catch {
      // Try next embedding model
    }
  }
  return null;
}
