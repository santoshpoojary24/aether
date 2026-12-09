import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ results: [] });

  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ results: [] });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ results: [] });

  const rl = await checkRateLimit(user.id, "general");
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  const [convRes, msgRes] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, title, updated_at")
      .eq("user_id", user.id)
      .textSearch("search_tsv", q, { type: "websearch" })
      .limit(8),
    supabase
      .from("messages")
      .select("id, conversation_id, content, created_at")
      .eq("user_id", user.id)
      .textSearch("search_tsv", q, { type: "websearch" })
      .limit(12),
  ]);

  const seen = new Set<string>();
  const results: Array<{ conversationId: string; title: string; snippet: string; updatedAt: string }> = [];

  for (const c of convRes.data ?? []) {
    seen.add(c.id);
    results.push({
      conversationId: c.id,
      title: c.title,
      snippet: "Matched conversation title",
      updatedAt: c.updated_at,
    });
  }

  for (const m of msgRes.data ?? []) {
    if (seen.has(m.conversation_id)) continue;
    seen.add(m.conversation_id);
    results.push({
      conversationId: m.conversation_id,
      title: "Matched message",
      snippet: m.content.slice(0, 140),
      updatedAt: m.created_at,
    });
  }

  return NextResponse.json({ results });
}
