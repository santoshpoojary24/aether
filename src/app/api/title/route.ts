import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { buildGeminiEndpointForSurface, getGeminiApiKey } from "@/lib/ai/gemini-config";
import { getVerifiedGeminiModels } from "@/lib/ai/gemini-probe";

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
      return NextResponse.json({ title: fallback });
    }

    const { snapshot } = await getVerifiedGeminiModels(false);
    const modelId = snapshot.availableModelIds[0];
    if (!modelId || (snapshot.surface !== "ai-studio" && snapshot.surface !== "vertex-express")) {
      return NextResponse.json({ title: fallback });
    }

    const target = buildGeminiEndpointForSurface(
      modelId,
      "generateContent",
      apiKey,
      snapshot.surface
    );
    const res = await fetch(target.url, {
      method: "POST",
      headers: target.headers,
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Generate a concise 3-5 word title for a chat starting with this prompt. Return ONLY the title without quotes or punctuation:\n\n${String(message).slice(0, 400)}`,
              },
            ],
          },
        ],
      }),
    });

    if (!res.ok) return NextResponse.json({ title: fallback });
    const data = await res.json();
    const title =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim()?.replace(/^["']|["']$/g, "") ||
      fallback;
    return NextResponse.json({ title: title.slice(0, 56) });
  } catch {
    return NextResponse.json({ title: "New Chat" });
  }
}
