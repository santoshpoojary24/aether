import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getAppOrigin } from "@/lib/url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ShareSchema = z.object({
  conversationId: z.string().optional(),
  title: z.string().min(1).max(160),
  model: z.string().default("gemini-2.5-flash"),
  messages: z.array(
    z.object({
      role: z.enum(["user", "assistant", "system"]),
      content: z.string(),
      thinkingContent: z.string().optional(),
      model: z.string().optional(),
      createdAt: z.string().optional(),
    })
  ),
});

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Configure Supabase to create public shareable links." },
      { status: 503 }
    );
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to share chats." }, { status: 401 });
  }

  const rl = await checkRateLimit(user.id, "general");
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  try {
    const body = ShareSchema.parse(await req.json());
    const slug = crypto.randomBytes(8).toString("base64url");

    const { error } = await supabase.from("shared_conversations").insert({
      slug,
      user_id: user.id,
      conversation_id: body.conversationId ?? null,
      title: body.title,
      model: body.model,
      messages: body.messages,
      is_public: true,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const origin = getAppOrigin(req);
    return NextResponse.json({ slug, url: `${origin}/share/${slug}` });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const slug = new URL(req.url).searchParams.get("slug");
  if (!slug) return NextResponse.json({ error: "Missing slug" }, { status: 400 });

  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await supabase
    .from("shared_conversations")
    .delete()
    .eq("slug", slug)
    .eq("user_id", user.id);

  return NextResponse.json({ ok: true });
}
