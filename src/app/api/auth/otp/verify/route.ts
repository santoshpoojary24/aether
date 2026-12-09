import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { normalizeEmail, verifyAndConsumeOtp } from "@/lib/auth/otp";
import { findAuthUserByEmail } from "@/lib/auth/find-user";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const runtime = "nodejs";

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  purpose: z.enum(["signin", "signup", "reset_password"]),
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit OTP code."),
  fullName: z.string().max(100).optional(),
  password: z.string().min(8, "Password must be at least 8 characters.").optional(),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await checkRateLimit(ip, "otp");
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many verification attempts. Please wait a minute." },
      { status: 429 }
    );
  }

  const admin = createAdminSupabase();
  const supabase = await createServerSupabase();
  if (!admin || !supabase) {
    return NextResponse.json(
      { error: "Supabase server configuration is incomplete." },
      { status: 503 }
    );
  }

  let body: z.infer<typeof VerifyOtpSchema>;
  try {
    body = VerifyOtpSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message || "Invalid verification payload." },
      { status: 400 }
    );
  }

  const email = normalizeEmail(body.email);

  if ((body.purpose === "signup" || body.purpose === "reset_password") && !body.password) {
    return NextResponse.json(
      { error: "A password of at least 8 characters is required." },
      { status: 400 }
    );
  }

  // 1. Verify 6-digit Brevo OTP & atomically mark consumed
  const check = await verifyAndConsumeOtp(email, body.purpose, body.code);
  if (!check.valid) {
    return NextResponse.json({ error: check.error || "Invalid OTP code." }, { status: 400 });
  }

  // 2. Execute the corresponding Supabase Auth lifecycle action
  if (body.purpose === "signup") {
    const displayName = body.fullName?.trim() || email.split("@")[0];
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password: body.password!,
      email_confirm: true,
      user_metadata: { full_name: displayName },
    });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message || "Could not create account." },
        { status: 400 }
      );
    }

    await admin.from("profiles").upsert(
      {
        id: created.user.id,
        email,
        full_name: displayName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    // Establish SSR cookie session immediately
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password: body.password!,
    });
    if (signInErr) {
      return NextResponse.json({
        ok: true,
        signedIn: false,
        message: "Account verified and created! You can now sign in.",
      });
    }

    return NextResponse.json({
      ok: true,
      signedIn: true,
      message: "Account verified! Redirecting to your workspace...",
    });
  }

  if (body.purpose === "reset_password") {
    const existing = await findAuthUserByEmail(email);
    if (!existing) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const { error: updErr } = await admin.auth.admin.updateUserById(existing.id, {
      password: body.password!,
      email_confirm: true,
    });
    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    // Automatically sign the user in with their newly reset password
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password: body.password!,
    });

    return NextResponse.json({
      ok: true,
      signedIn: !signInErr,
      message: !signInErr
        ? "Password reset successfully! Signing you in..."
        : "Password updated! You can now sign in with your new password.",
    });
  }

  // purpose === "signin" (Passwordless Email OTP Sign In)
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });

  const hashedToken = linkData?.properties?.hashed_token;
  if (linkErr || !hashedToken) {
    return NextResponse.json(
      { error: linkErr?.message || "Could not initialize sign-in session." },
      { status: 500 }
    );
  }

  const { error: sessionErr } = await supabase.auth.verifyOtp({
    token_hash: hashedToken,
    type: "magiclink",
  });
  if (sessionErr) {
    return NextResponse.json({ error: sessionErr.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    signedIn: true,
    message: "Verified! Entering your workspace...",
  });
}
