import "server-only";
import { getGeminiApiKey } from "@/lib/ai/gemini-config";
import { getVerifiedSurface } from "@/lib/ai/gemini-probe";

export async function generateEmbedding(text: string): Promise<number[] | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const surface = await getVerifiedSurface();
  const clipped = text.slice(0, 8000);

  if (surface === "vertex-express") {
    const project = process.env.GOOGLE_CLOUD_PROJECT?.trim();
    const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || "us-central1";
    const url = project
      ? `https://${location}-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}/publishers/google/models/text-embedding-004:predict`
      : "https://aiplatform.googleapis.com/v1/publishers/google/models/text-embedding-004:predict";

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({ instances: [{ content: clipped }] }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.predictions?.[0]?.embeddings?.values ?? null;
  }

  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        model: "models/text-embedding-004",
        content: { parts: [{ text: clipped }] },
      }),
    }
  );

  if (!res.ok) return null;
  const json = await res.json();
  return json?.embedding?.values ?? null;
}
