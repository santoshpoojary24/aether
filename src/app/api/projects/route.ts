import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ projects: [] });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ projects: [] });

  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, system_instructions, color, updated_at")
    .order("updated_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    projects: (data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      systemInstructions: p.system_instructions,
      color: p.color,
      updatedAt: p.updated_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { data, error } = await supabase
    .from("projects")
    .insert({
      user_id: user.id,
      name: String(body.name || "Untitled Project").slice(0, 80),
      description: String(body.description || "").slice(0, 300),
      system_instructions: String(body.systemInstructions || "").slice(0, 6000),
      color: body.color || "#4F46E5",
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    project: {
      id: data.id,
      name: data.name,
      description: data.description,
      systemInstructions: data.system_instructions,
      color: data.color,
      updatedAt: data.updated_at,
    },
  });
}
