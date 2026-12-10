import { NextRequest, NextResponse } from "next/server";
import type { GenerateContentResponse } from "@google/genai";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createGeminiClient } from "@/lib/ai/gemini-client";
import { getGeminiApiKey } from "@/lib/ai/gemini-config";
import { getAllVerifiedModels } from "@/lib/ai/multi-probe";
import {
  buildGeminiTools,
  buildRealtimeGroundingInstruction,
  extractCitationsFromResponse,
} from "@/lib/ai/grounding";
import { parseModelId } from "@/lib/ai/models";
import { getProviderApiKey, OPENAI_COMPAT_PROVIDERS } from "@/lib/ai/provider-registry";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await checkRateLimit(ip, "general");
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  try {
    const { message } = await req.json();
    const fallback = String(message || "New Chat").slice(0, 42).trim();
    if (!message) {
      return NextResponse.json({ title: fallback, sources: [] });
    }

    const snapshot = await getAllVerifiedModels(false);
    const firstModel = snapshot.models[0];
    if (!firstModel) {
      return NextResponse.json({ title: fallback, sources: [] });
    }

    const promptText = `Generate a concise 3-5 word title for a chat starting with this prompt. Return ONLY the title without quotes or punctuation:\n\n${String(message).slice(0, 400)}`;
    const { provider, apiModelId } = parseModelId(firstModel.id);

    if (provider === "google") {
      const apiKey = getGeminiApiKey();
      const surface =
        snapshot.geminiSurface === "vertex-express" ? "vertex-express" : "ai-studio";
      const sdk = apiKey ? createGeminiClient(apiKey, surface) : null;
      if (!sdk) return NextResponse.json({ title: fallback, sources: [] });

      let response: GenerateContentResponse;
      try {
        response = await sdk.client.models.generateContent({
          model: apiModelId,
          contents: promptText,
          config: {
            systemInstruction: buildRealtimeGroundingInstruction(),
            tools: buildGeminiTools({ enableGoogleSearch: true }),
            maxOutputTokens: 32,
          },
        });
      } catch {
        response = await sdk.client.models.generateContent({
          model: apiModelId,
          contents: promptText,
          config: { maxOutputTokens: 32 },
        });
      }

      const rawTitle = response.text?.trim()?.replace(/^["']|["']$/g, "") || fallback;
      const sources = extractCitationsFromResponse(response);
      return NextResponse.json({ title: rawTitle.slice(0, 56), sources });
    }

    // OpenAI-compatible title fallback when Gemini is unavailable
    const def = OPENAI_COMPAT_PROVIDERS[provider];
    const apiKey = getProviderApiKey(provider);
    if (!apiKey) return NextResponse.json({ title: fallback, sources: [] });

    const res = await fetch(`${def.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(def.extraHeaders ?? {}),
      },
      body: JSON.stringify({
        model: apiModelId,
        messages: [{ role: "user", content: promptText }],
        max_tokens: 24,
        stream: false,
      }),
    });

    if (!res.ok) return NextResponse.json({ title: fallback, sources: [] });
    const data = await res.json();
    const rawTitle =
      String(data?.choices?.[0]?.message?.content || "")
        .trim()
        .replace(/^["']|["']$/g, "") || fallback;
    return NextResponse.json({ title: rawTitle.slice(0, 56), sources: [] });
  } catch {
    return NextResponse.json({ title: "New Chat", sources: [] });
  }
}
