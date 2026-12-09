import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { AetherMark } from "@/components/ui/AetherMark";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";

export const dynamic = "force-dynamic";

export default async function SharedChatPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createServerSupabase();
  if (!supabase) notFound();

  const { data } = await supabase
    .from("shared_conversations")
    .select("title, model, messages, created_at")
    .eq("slug", slug)
    .eq("is_public", true)
    .single();

  if (!data) notFound();

  const messages = Array.isArray(data.messages)
    ? (data.messages as Array<{ role: string; content: string; model?: string }>)
    : [];

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#090D16] px-4 py-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="flex items-center justify-between pb-4 border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-3">
            <AetherMark size={24} />
            <div>
              <h1 className="font-display font-semibold tracking-tight text-2xl">{data.title}</h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Shared read-only snapshot · {data.model} ·{" "}
                {new Date(data.created_at).toLocaleDateString()}
              </p>
            </div>
          </div>
          <Link
            href="/chat"
            className="px-4 py-2 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium"
          >
            Open Aether AI
          </Link>
        </header>

        <div className="space-y-5">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {m.role === "user" ? (
                <div className="max-w-[85%] rounded-3xl px-4 py-3 bg-[#E6EEF9] dark:bg-[#172136] text-[15px] whitespace-pre-wrap">
                  {m.content}
                </div>
              ) : (
                <div className="w-full rounded-2xl p-4 glass-panel">
                  <MarkdownRenderer content={m.content} />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
