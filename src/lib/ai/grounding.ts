import type { GenerateContentResponse, Tool } from "@google/genai";
import type { Citation } from "@/types/chat";

/**
 * Shared real-time grounding instruction added to Gemini API requests so the model
 * proactively invokes Google Search for time-sensitive queries instead of relying on
 * outdated training data.
 */
export function buildRealtimeGroundingInstruction(now: Date = new Date()): string {
  const currentDate = now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return [
    `Current UTC Date: ${currentDate}.`,
    "Grounding with Google Search is enabled. Your internal training data may be outdated. You MUST invoke Google Search before answering ANY time-sensitive or mutable-fact query—including current leaders, chief ministers, presidents, prime ministers, officeholders, breaking news, dates, live prices, market data, sports scores, software releases, or recent events.",
    "Always verify the current incumbent or latest status via Google Search as of the current date above, and answer directly in concise plain text based on the verified search results.",
  ].join(" ");
}

/**
 * Builds the `@google/genai` tools array with `{ googleSearch: {} }` enabled by default.
 */
export function buildGeminiTools(options: {
  enableGoogleSearch?: boolean;
  functionDeclarations?: NonNullable<Tool["functionDeclarations"]>;
}): Tool[] {
  const tools: Tool[] = [];
  const enableSearch = options.enableGoogleSearch ?? true;

  if (options.functionDeclarations && options.functionDeclarations.length > 0) {
    tools.push({ functionDeclarations: options.functionDeclarations });
  }

  if (enableSearch) {
    tools.push({ googleSearch: {} });
  }

  return tools;
}

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

export interface GroundingChunkLike {
  web?: {
    uri?: string | null;
    title?: string | null;
  } | null;
}

export interface GroundingMetadataLike {
  groundingChunks?: GroundingChunkLike[] | null;
  webSearchQueries?: string[] | null;
}

/**
 * Safely extracts deduplicated web source links from `groundingMetadata.groundingChunks`.
 * Returns an empty array if grounding metadata is absent, null, or contains no valid web URIs.
 */
export function extractGroundingCitations(
  metadata: GroundingMetadataLike | undefined | null
): Citation[] {
  if (!metadata || !Array.isArray(metadata.groundingChunks)) {
    return [];
  }

  const seen = new Set<string>();
  const citations: Citation[] = [];

  for (const chunk of metadata.groundingChunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    const title = chunk?.web?.title?.trim() || safeHostname(uri);
    citations.push({
      title,
      url: uri,
      source: safeHostname(uri),
    });
  }

  return citations;
}

/**
 * Extracts grounding citations directly from a `@google/genai` GenerateContentResponse.
 */
export function extractCitationsFromResponse(
  response: GenerateContentResponse | undefined | null
): Citation[] {
  const metadata = response?.candidates?.[0]?.groundingMetadata as
    | GroundingMetadataLike
    | undefined
    | null;
  return extractGroundingCitations(metadata);
}
