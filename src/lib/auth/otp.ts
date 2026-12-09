import "server-only";
import crypto from "crypto";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { OtpEmailPurpose } from "@/lib/email/brevo";

export const OTP_COOLDOWN_SEC = 30;
export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const OTP_WINDOW_MAX_SENDS = 5;

interface MemoryOtpRecord {
  id: string;
  email: string;
  purpose: OtpEmailPurpose;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  consumedAt: number | null;
  expiresAt: number;
  createdAt: number;
}

const globalOtp = globalThis as unknown as {
  __aetherOtpRecords?: MemoryOtpRecord[];
};
const memoryRecords: MemoryOtpRecord[] = globalOtp.__aetherOtpRecords ?? [];
globalOtp.__aetherOtpRecords = memoryRecords;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function getOtpSigningSecret(): string {
  return (
    process.env.MCP_ENCRYPTION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.BREVO_API_KEY?.trim() ||
    "aether-local-otp-signing-secret"
  );
}

export function hashOtpCode(
  email: string,
  purpose: OtpEmailPurpose,
  code: string
): string {
  return crypto
    .createHmac("sha256", getOtpSigningSecret())
    .update(`${normalizeEmail(email)}|${purpose}|${code.trim()}`)
    .digest("hex");
}

export function verifyOtpHash(
  email: string,
  purpose: OtpEmailPurpose,
  code: string,
  expectedHash: string
): boolean {
  try {
    const actual = Buffer.from(hashOtpCode(email, purpose, code), "hex");
    const expected = Buffer.from(expectedHash, "hex");
    if (actual.length === 0 || actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export interface OtpRateCheckResult {
  allowed: boolean;
  retryAfterSec: number;
  reason?: string;
}

function pruneMemory(now: number) {
  const cutoff = now - OTP_WINDOW_MS * 2;
  for (let i = memoryRecords.length - 1; i >= 0; i--) {
    if (memoryRecords[i].createdAt < cutoff) {
      memoryRecords.splice(i, 1);
    }
  }
}

/**
 * Enforces:
 * 1) Strict 30-second cooldown per email between consecutive OTP sends.
 * 2) Max 5 OTPs per email within a rolling 15-minute window.
 */
export async function checkOtpSendCooldown(
  rawEmail: string,
  now = Date.now()
): Promise<OtpRateCheckResult> {
  const email = normalizeEmail(rawEmail);
  pruneMemory(now);

  // Check in-memory guard first (instantaneous protection against race conditions)
  const memForEmail = memoryRecords
    .filter((r) => r.email === email && r.createdAt >= now - OTP_WINDOW_MS)
    .sort((a, b) => b.createdAt - a.createdAt);

  if (memForEmail.length > 0) {
    const elapsedSec = Math.floor((now - memForEmail[0].createdAt) / 1000);
    if (elapsedSec < OTP_COOLDOWN_SEC) {
      const wait = Math.max(1, OTP_COOLDOWN_SEC - elapsedSec);
      return {
        allowed: false,
        retryAfterSec: wait,
        reason: `Please wait ${wait}s before requesting another OTP.`,
      };
    }
    if (memForEmail.length >= OTP_WINDOW_MAX_SENDS) {
      const oldest = memForEmail[memForEmail.length - 1].createdAt;
      const wait = Math.max(30, Math.ceil((oldest + OTP_WINDOW_MS - now) / 1000));
      return {
        allowed: false,
        retryAfterSec: wait,
        reason: "Too many OTP requests for this email. Please try again in a few minutes.",
      };
    }
  }

  // Also check persistent Supabase table if migration 005 is applied
  const admin = createAdminSupabase();
  if (admin) {
    const windowIso = new Date(now - OTP_WINDOW_MS).toISOString();
    const { data, error } = await admin
      .from("email_otp_codes")
      .select("created_at")
      .eq("email", email)
      .gte("created_at", windowIso)
      .order("created_at", { ascending: false })
      .limit(OTP_WINDOW_MAX_SENDS + 1);

    if (!error && Array.isArray(data) && data.length > 0) {
      const latestMs = new Date(data[0].created_at).getTime();
      const elapsedSec = Math.floor((now - latestMs) / 1000);
      if (elapsedSec < OTP_COOLDOWN_SEC) {
        const wait = Math.max(1, OTP_COOLDOWN_SEC - elapsedSec);
        return {
          allowed: false,
          retryAfterSec: wait,
          reason: `Please wait ${wait}s before requesting another OTP.`,
        };
      }
      if (data.length >= OTP_WINDOW_MAX_SENDS) {
        const oldestMs = new Date(data[data.length - 1].created_at).getTime();
        const wait = Math.max(30, Math.ceil((oldestMs + OTP_WINDOW_MS - now) / 1000));
        return {
          allowed: false,
          retryAfterSec: wait,
          reason: "Too many OTP requests for this email. Please wait before trying again.",
        };
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export async function storeIssuedOtp(
  rawEmail: string,
  purpose: OtpEmailPurpose,
  code: string,
  now = Date.now()
): Promise<string> {
  const email = normalizeEmail(rawEmail);
  const id = crypto.randomUUID();
  const codeHash = hashOtpCode(email, purpose, code);
  const expiresAt = now + OTP_TTL_MS;

  // Invalidate any prior active OTPs in memory for the same email + purpose
  for (const r of memoryRecords) {
    if (r.email === email && r.purpose === purpose && !r.consumedAt) {
      r.consumedAt = now;
    }
  }
  memoryRecords.push({
    id,
    email,
    purpose,
    codeHash,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    consumedAt: null,
    expiresAt,
    createdAt: now,
  });

  const admin = createAdminSupabase();
  if (admin) {
    // Mark previous unconsumed OTPs for this email+purpose consumed, then insert fresh record
    await admin
      .from("email_otp_codes")
      .update({ consumed_at: new Date(now).toISOString() })
      .eq("email", email)
      .eq("purpose", purpose)
      .is("consumed_at", null);

    await admin.from("email_otp_codes").insert({
      id,
      email,
      purpose,
      code_hash: codeHash,
      attempts: 0,
      max_attempts: OTP_MAX_ATTEMPTS,
      expires_at: new Date(expiresAt).toISOString(),
      created_at: new Date(now).toISOString(),
    });
  }

  return id;
}

export async function revokeIssuedOtp(id: string) {
  const idx = memoryRecords.findIndex((r) => r.id === id);
  if (idx >= 0) memoryRecords.splice(idx, 1);

  const admin = createAdminSupabase();
  if (admin) {
    await admin.from("email_otp_codes").delete().eq("id", id);
  }
}

export async function verifyAndConsumeOtp(
  rawEmail: string,
  purpose: OtpEmailPurpose,
  code: string,
  now = Date.now()
): Promise<{ valid: boolean; error?: string }> {
  const email = normalizeEmail(rawEmail);
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { valid: false, error: "Please enter a valid 6-digit OTP code." };
  }

  // Try persistent Supabase table first
  const admin = createAdminSupabase();
  if (admin) {
    const { data, error } = await admin
      .from("email_otp_codes")
      .select("*")
      .eq("email", email)
      .eq("purpose", purpose)
      .is("consumed_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data) {
      if (new Date(data.expires_at).getTime() < now) {
        return { valid: false, error: "OTP has expired. Please request a new code." };
      }
      if ((data.attempts ?? 0) >= (data.max_attempts ?? OTP_MAX_ATTEMPTS)) {
        return {
          valid: false,
          error: "Too many incorrect attempts. Please request a new OTP.",
        };
      }

      const matches = verifyOtpHash(email, purpose, cleanCode, data.code_hash);
      if (!matches) {
        const nextAttempts = (data.attempts ?? 0) + 1;
        await admin
          .from("email_otp_codes")
          .update({
            attempts: nextAttempts,
            ...(nextAttempts >= (data.max_attempts ?? OTP_MAX_ATTEMPTS)
              ? { consumed_at: new Date(now).toISOString() }
              : {}),
          })
          .eq("id", data.id);
        const remaining = Math.max(0, (data.max_attempts ?? OTP_MAX_ATTEMPTS) - nextAttempts);
        return {
          valid: false,
          error:
            remaining > 0
              ? `Invalid OTP code. ${remaining} attempt(s) remaining.`
              : "Too many incorrect attempts. Please request a new OTP.",
        };
      }

      // Atomic consume check to prevent double-use
      const { data: consumed } = await admin
        .from("email_otp_codes")
        .update({ consumed_at: new Date(now).toISOString() })
        .eq("id", data.id)
        .is("consumed_at", null)
        .select("id");

      if (!consumed || consumed.length === 0) {
        return { valid: false, error: "This OTP has already been used." };
      }
      // Also mark memory record consumed
      const memMatch = memoryRecords.find((r) => r.id === data.id);
      if (memMatch) memMatch.consumedAt = now;
      return { valid: true };
    }
  }

  // Fallback to in-memory OTP store (for local dev before running migration 005 or tests)
  const latestMem = memoryRecords
    .filter((r) => r.email === email && r.purpose === purpose && !r.consumedAt)
    .sort((a, b) => b.createdAt - a.createdAt)[0];

  if (!latestMem) {
    return { valid: false, error: "No active OTP found. Please request a new code." };
  }
  if (latestMem.expiresAt < now) {
    latestMem.consumedAt = now;
    return { valid: false, error: "OTP has expired. Please request a new code." };
  }
  if (latestMem.attempts >= latestMem.maxAttempts) {
    latestMem.consumedAt = now;
    return { valid: false, error: "Too many incorrect attempts. Please request a new OTP." };
  }

  if (!verifyOtpHash(email, purpose, cleanCode, latestMem.codeHash)) {
    latestMem.attempts += 1;
    const remaining = Math.max(0, latestMem.maxAttempts - latestMem.attempts);
    if (remaining === 0) latestMem.consumedAt = now;
    return {
      valid: false,
      error:
        remaining > 0
          ? `Invalid OTP code. ${remaining} attempt(s) remaining.`
          : "Too many incorrect attempts. Please request a new OTP.",
    };
  }

  latestMem.consumedAt = now;
  return { valid: true };
}

export function __resetMemoryOtpStoreForTests() {
  memoryRecords.length = 0;
}
