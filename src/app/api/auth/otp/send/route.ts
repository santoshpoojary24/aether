import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { isBrevoConfigured, sendBrevoOtpEmail } from "@/lib/email/brevo";
import {
  checkOtpSendCooldown,
  generateSixDigitOtp,
  normalizeEmail,
  OTP_COOLDOWN_SEC,
  revokeIssuedOtp,
  storeIssuedOtp,
} from "@/lib/auth/otp";
import { findAuthUserByEmail } from "@/lib/auth/find-user";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const runtime = "nodejs";

const SendOtpSchema = z.object({
  email: z.string().email("Please enter a valid email address."),
  purpose: z.enum(["signin", "signup", "reset_password"]),
  fullName: z.string().max(100).optional(),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const ipLimit = await checkRateLimit(ip, "otp");
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many OTP requests from this network. Please wait a minute.",
        retryAfterSec: 60,
      },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  if (!isBrevoConfigured()) {
    return NextResponse.json(
      {
        error:
          "Brevo Email OTP is not configured yet. Add BREVO_API_KEY and BREVO_SENDER_EMAIL in .env.local.",
      },
      { status: 503 }
    );
  }

  if (!createAdminSupabase()) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required in .env.local for Email OTP." },
      { status: 503 }
    );
  }

  let body: z.infer<typeof SendOtpSchema>;
  try {
    body = SendOtpSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message || "Invalid email or OTP request." },
      { status: 400 }
    );
  }

  const email = normalizeEmail(body.email);

  // Enforce strict 30-second cooldown & 15-minute cap BEFORE sending email
  const cooldown = await checkOtpSendCooldown(email);
  if (!cooldown.allowed) {
    return NextResponse.json(
      {
        error: cooldown.reason || `Please wait ${cooldown.retryAfterSec}s before requesting another OTP.`,
        retryAfterSec: cooldown.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(cooldown.retryAfterSec) },
      }
    );
  }

  // Validate account existence per purpose
  const existingUser = await findAuthUserByEmail(email);
  if (body.purpose === "signup" && existingUser) {
    return NextResponse.json(
      { error: "An account with this email already exists. Please sign in instead." },
      { status: 409 }
    );
  }
  if ((body.purpose === "signin" || body.purpose === "reset_password") && !existingUser) {
    return NextResponse.json(
      { error: "No account found with this email address. Please sign up first." },
      { status: 404 }
    );
  }

  const code = generateSixDigitOtp();
  const otpId = await storeIssuedOtp(email, body.purpose, code);

  try {
    await sendBrevoOtpEmail({
      toEmail: email,
      toName: body.fullName?.trim(),
      code,
      purpose: body.purpose,
    });
  } catch (err) {
    // Roll back stored OTP so user isn't penalized with a 30s cooldown on a failed send
    await revokeIssuedOtp(otpId);
    return NextResponse.json(
      { error: (err as Error)?.message || "Failed to send OTP email via Brevo." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    cooldownSec: OTP_COOLDOWN_SEC,
    message: `A 6-digit verification code has been sent to ${email}.`,
  });
}
