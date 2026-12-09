import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/url";

function getSafeRedirectPath(rawNext: string | null): string {
  if (!rawNext) return "/chat";
  if (!rawNext.startsWith("/") || rawNext.startsWith("//")) return "/chat";
  return rawNext;
}

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const redirectOrigin = getAppOrigin(request);
  const code = searchParams.get("code");
  const next = getSafeRedirectPath(searchParams.get("next"));
  const oauthError = searchParams.get("error");
  const oauthErrorDesc = searchParams.get("error_description");

  if (oauthError) {
    const msg = oauthErrorDesc || oauthError;
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent(msg)}`
    );
  }

  if (code) {
    const supabase = await createServerSupabase();
    if (!supabase) {
      return NextResponse.redirect(
        `${redirectOrigin}/login?error=${encodeURIComponent("Supabase is not configured on the server.")}`
      );
    }

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(
        `${redirectOrigin}/login?error=${encodeURIComponent(error.message)}`
      );
    }

    // Sync Google/GitHub display name & avatar into public.profiles
    const user = data?.user;
    if (user) {
      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const fullName =
        (typeof meta.full_name === "string" && meta.full_name) ||
        (typeof meta.name === "string" && meta.name) ||
        user.email?.split("@")[0] ||
        "";
      const avatarUrl =
        (typeof meta.avatar_url === "string" && meta.avatar_url) ||
        (typeof meta.picture === "string" && meta.picture) ||
        null;

      await supabase.from("profiles").upsert(
        {
          id: user.id,
          email: user.email ?? null,
          full_name: fullName,
          avatar_url: avatarUrl,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    }

    return NextResponse.redirect(`${redirectOrigin}${next}`);
  }

  return NextResponse.redirect(
    `${redirectOrigin}/login?error=${encodeURIComponent("Missing authentication code. Please try signing in again.")}`
  );
}
