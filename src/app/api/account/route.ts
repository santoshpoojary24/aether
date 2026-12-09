import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export const runtime = "nodejs";

const ProfilePatchSchema = z.object({
  fullName: z.string().min(1).max(100).optional(),
  avatarUrl: z.string().url().or(z.literal("")).optional(),
});

export async function GET(req: NextRequest) {
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(user.id, "general");
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  const isExport = new URL(req.url).searchParams.get("export") === "true";
  if (!isExport) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, email, full_name, avatar_url, plan_tier")
      .eq("id", user.id)
      .single();
    return NextResponse.json({ profile });
  }

  // Full GDPR Portable Data Export
  const [profile, projects, conversations, messages, documents, ledger] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("projects").select("*").eq("user_id", user.id),
    supabase.from("conversations").select("*").eq("user_id", user.id),
    supabase.from("messages").select("*").eq("user_id", user.id),
    supabase.from("documents").select("id, file_name, mime_type, size_bytes, created_at").eq("user_id", user.id),
    supabase.from("token_usage_ledger").select("*").eq("user_id", user.id),
  ]);

  const bundle = {
    exportedAt: new Date().toISOString(),
    profile: profile.data,
    projects: projects.data ?? [],
    conversations: conversations.data ?? [],
    messages: messages.data ?? [],
    documents: documents.data ?? [],
    tokenUsageLedger: ledger.data ?? [],
  };

  return new NextResponse(JSON.stringify(bundle, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="aether-gdpr-export-${Date.now()}.json"`,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(user.id, "general");
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  try {
    const body = ProfilePatchSchema.parse(await req.json());
    const { error } = await supabase
      .from("profiles")
      .update({
        ...(body.fullName !== undefined ? { full_name: body.fullName } : {}),
        ...(body.avatarUrl !== undefined ? { avatar_url: body.avatarUrl || null } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Invalid profile payload" }, { status: 400 });
  }
}

export async function DELETE() {
  const supabase = await createServerSupabase();
  const admin = createAdminSupabase();
  if (!supabase || !admin) {
    return NextResponse.json(
      { error: "Account deletion requires SUPABASE_SERVICE_ROLE_KEY on the server." },
      { status: 503 }
    );
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(user.id, "billing");
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  // Clean up user storage files before cascading user deletion
  const { data: docs } = await supabase
    .from("documents")
    .select("storage_path")
    .eq("user_id", user.id);
  const paths = (docs ?? [])
    .map((d) => d.storage_path)
    .filter((p): p is string => Boolean(p && p !== "inline"));
  if (paths.length > 0) {
    await admin.storage.from("attachments").remove(paths);
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await supabase.auth.signOut();

  return NextResponse.json({ ok: true });
}
