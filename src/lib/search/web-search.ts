import { Citation } from "@/types/chat";

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function searchTavily(query: string, apiKey: string): Promise<Citation[]> {
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: 6,
        search_depth: "basic",
        include_answer: true,
      }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const out: Citation[] = [];
    if (typeof data.answer === "string" && data.answer.trim()) {
      out.push({
        title: "Tavily Live Answer Summary",
        url: "https://tavily.com",
        snippet: data.answer.trim().slice(0, 500),
        source: "tavily.com",
      });
    }
    for (const item of (data.results ?? []) as Array<Record<string, string>>) {
      if (!item.url) continue;
      out.push({
        title: item.title || item.url,
        url: item.url,
        snippet: item.content?.slice(0, 450),
        source: safeHostname(item.url),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchBrave(query: string, apiKey: string): Promise<Citation[]> {
  try {
    const res = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=6`,
      {
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": apiKey,
        },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const results = (data?.web?.results ?? []) as Array<{
      title?: string;
      url?: string;
      description?: string;
    }>;
    return results
      .filter((r) => Boolean(r.url))
      .map((r) => ({
        title: r.title || r.url!,
        url: r.url!,
        snippet: r.description?.slice(0, 450),
        source: safeHostname(r.url!),
      }));
  } catch {
    return [];
  }
}

/**
 * Live Wikipedia API search + full intro extract for the top 2 matching pages.
 * Always accessible from Vercel serverless IPs and updated rapidly for officeholders/facts.
 */
async function searchWikipedia(query: string): Promise<Citation[]> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=3&utf8=1&format=json`;
    const searchRes = await fetch(searchUrl, {
      headers: { "User-Agent": "AetherAI/1.0 (https://aetherrrai.vercel.app)" },
      signal: AbortSignal.timeout(4500),
    });
    if (!searchRes.ok) return [];
    const searchJson = await searchRes.json();
    const hits = (searchJson?.query?.search ?? []) as Array<{
      pageid?: number;
      title?: string;
      snippet?: string;
    }>;
    if (hits.length === 0) return [];

    // Fetch clean intro extracts for top 2 hits so current incumbent/date facts are complete
    const topTitles = hits
      .slice(0, 2)
      .map((h) => h.title)
      .filter((t): t is string => Boolean(t));

    const extractsByTitle = new Map<string, string>();
    if (topTitles.length > 0) {
      try {
        const extUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exchars=700&titles=${encodeURIComponent(
          topTitles.join("|")
        )}&format=json`;
        const extRes = await fetch(extUrl, {
          headers: { "User-Agent": "AetherAI/1.0 (https://aetherrrai.vercel.app)" },
          signal: AbortSignal.timeout(4500),
        });
        if (extRes.ok) {
          const extJson = await extRes.json();
          const pages = (extJson?.query?.pages ?? {}) as Record<
            string,
            { title?: string; extract?: string }
          >;
          for (const page of Object.values(pages)) {
            if (page.title && page.extract) {
              extractsByTitle.set(page.title, page.extract.trim());
            }
          }
        }
      } catch {
        // Fall back to search snippets
      }
    }

    return hits.slice(0, 3).map((hit) => {
      const title = hit.title || "Wikipedia";
      const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
      const snippet =
        extractsByTitle.get(title) || decodeHtmlEntities(hit.snippet || "");
      return {
        title: `${title} — Wikipedia`,
        url,
        snippet: snippet.slice(0, 650),
        source: "en.wikipedia.org",
      };
    });
  } catch {
    return [];
  }
}

/**
 * Live Google News RSS search (zero API key, reliable on Vercel/AWS IPs, includes pubDate).
 */
async function searchGoogleNewsRss(query: string): Promise<Citation[]> {
  try {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      query
    )}&hl=en-IN&gl=IN&ceid=IN:en`;
    const res = await fetch(rssUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AetherAI/1.0)" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
    const out: Citation[] = [];

    for (const block of items.slice(0, 5)) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);

      const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : "";
      const url = linkMatch ? decodeHtmlEntities(linkMatch[1]) : "";
      const pubDate = pubMatch ? decodeHtmlEntities(pubMatch[1]) : "";
      const publisher = sourceMatch ? decodeHtmlEntities(sourceMatch[1]) : "Google News";

      if (!title || !url) continue;
      out.push({
        title,
        url,
        snippet: `${title}${pubDate ? ` (Published: ${pubDate})` : ""} — Source: ${publisher}`,
        source: publisher,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Best-effort DuckDuckGo HTML web search fallback (zero API key).
 */
async function searchDuckDuckGoHtml(query: string): Promise<Citation[]> {
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return [];
    const html = await res.text();

    const results: Citation[] = [];
    const blockRx =
      /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/div>)?/gi;

    let match: RegExpExecArray | null;
    while ((match = blockRx.exec(html)) !== null && results.length < 4) {
      let rawUrl = decodeHtmlEntities(match[1]);
      if (rawUrl.includes("uddg=")) {
        try {
          const parsed = new URL(rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl);
          const uddg = parsed.searchParams.get("uddg");
          if (uddg) rawUrl = uddg;
        } catch {
          // keep rawUrl
        }
      }
      if (!rawUrl.startsWith("http")) continue;
      const title = decodeHtmlEntities(match[2]);
      const snippet = decodeHtmlEntities(match[3] || match[4] || "");
      if (!title) continue;

      results.push({
        title,
        url: rawUrl,
        snippet: snippet.slice(0, 420),
        source: safeHostname(rawUrl),
      });
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Runs live web search for any AI provider.
 * 1) Uses Tavily or Brave Search API when configured.
 * 2) Automatically falls back to zero-key live Wikipedia + Google News RSS + DuckDuckGo HTML
 *    in parallel so Cohere, NVIDIA, OpenRouter, xKiro, and Agnes always get real-time data.
 */
export async function runWebSearch(query: string): Promise<Citation[]> {
  const cleanQuery = query.trim().slice(0, 260);
  if (!cleanQuery) return [];

  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (tavilyKey) {
    const tavilyRes = await searchTavily(cleanQuery, tavilyKey);
    if (tavilyRes.length > 0) return tavilyRes;
  }

  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (braveKey) {
    const braveRes = await searchBrave(cleanQuery, braveKey);
    if (braveRes.length > 0) return braveRes;
  }

  const [wikiRes, newsRes, ddgRes] = await Promise.all([
    searchWikipedia(cleanQuery),
    searchGoogleNewsRss(cleanQuery),
    searchDuckDuckGoHtml(cleanQuery),
  ]);

  const merged: Citation[] = [];
  const seen = new Set<string>();

  for (const item of [...wikiRes, ...newsRes, ...ddgRes]) {
    if (!item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    merged.push(item);
    if (merged.length >= 7) break;
  }

  return merged;
}
