import { Citation } from "@/types/chat";

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

export async function runWebSearch(query: string): Promise<Citation[]> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (!tavilyKey) return [];

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: tavilyKey,
      query,
      max_results: 5,
      include_answer: false,
    }),
  });

  if (!res.ok) return [];
  const data = await res.json();
  return (data.results ?? []).map((item: Record<string, string>) => ({
    title: item.title || item.url,
    url: item.url,
    snippet: item.content?.slice(0, 420),
    source: safeHostname(item.url),
  }));
}
