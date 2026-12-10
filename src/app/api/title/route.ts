import { NextRequest, NextResponse } from "next/server";
import type { GenerateContentResponse } from "@google/genai";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createGeminiClient } from "@/lib/ai/gemini-client";
import { getGeminiApiKey } from "@/lib/ai/gemini-config";
import { getVerifiedGeminiModels } from "@/lib/ai/gemini-probe";
import {
  buildGeminiTools,
  buildRealtimeGroundingInstruction,
  extractCitationsFromResponse,
} from "@/lib/ai/grounding";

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
    const apiKey = getGeminiApiKey();
    if (!apiKey || !message) {
      return NextResponse.json({ title: fallback, sources: [] });
    }

    const { snapshot } = await getVerifiedGeminiModels(false);
    const modelId = snapshot.availableModelIds[0];
    if (!modelId || (snapshot.surface !== "ai-studio" && snapshot.surface !== "vertex-express")) {
      return NextResponse.json({ title: fallback, sources: [] });
    }

    const sdk = createGeminiClient(apiKey, snapshot.surface);
    if (!sdk) {
      return NextResponse.json({ title: fallback, sources: [] });
    }

    const promptText = `Generate a concise 3-5 word title for a chat starting with this prompt. Return ONLY the title without quotes or punctuation:\n\n${String(message).slice(0, 400)}`;

    let response: GenerateContentResponse;
    try {
      response = await sdk.client.models.generateContent({
        model: modelId,
        contents: promptText,
        config: {
          systemInstruction: buildRealtimeGroundingInstruction(),
          tools: buildGeminiTools({ enableGoogleSearch: true }),
          maxOutputTokens: 32,
        },
      });
    } catch {
      // Safe fallback if a lightweight model rejects search tool on title generation
      response = await sdk.client.models.generateContent({
        model: modelId,
        contents: promptText,
        config: {
          maxOutputTokens: 32,
        },
      });
    }

    const rawTitle = response.text?.trim()?.replace(/^["']|["']$/g, "") || fallback;
    const sources = extractCitationsFromResponse(response);
    return NextResponse.json({ title: rawTitle.slice(0, 56), sources });
  } catch {
    return NextResponse.json({ title: "New Chat", sources: [] });
  }
}
