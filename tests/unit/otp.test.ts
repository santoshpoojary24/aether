import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabase: () => null,
}));

import {
  __resetMemoryOtpStoreForTests,
  checkOtpSendCooldown,
  generateSixDigitOtp,
  hashOtpCode,
  OTP_COOLDOWN_SEC,
  OTP_MAX_ATTEMPTS,
  storeIssuedOtp,
  verifyAndConsumeOtp,
  verifyOtpHash,
} from "@/lib/auth/otp";

describe("Brevo Email OTP Engine & 30-Second Rate Limiting", () => {
  beforeEach(() => {
    __resetMemoryOtpStoreForTests();
  });

  it("generates 6-digit codes and binds HMAC hashes to email + purpose", () => {
    const code = generateSixDigitOtp();
    expect(code).toMatch(/^\d{6}$/);

    const hash = hashOtpCode("User@Example.com", "reset_password", code);
    expect(verifyOtpHash("user@example.com", "reset_password", code, hash)).toBe(true);
    expect(verifyOtpHash("user@example.com", "signin", code, hash)).toBe(false);
    expect(verifyOtpHash("other@example.com", "reset_password", code, hash)).toBe(false);
    expect(verifyOtpHash("user@example.com", "reset_password", "000000", hash)).toBe(false);
  });

  it("enforces strict 30-second cooldown between OTP requests", async () => {
    const t0 = 1_750_000_000_000;
    const firstCheck = await checkOtpSendCooldown("alice@example.com", t0);
    expect(firstCheck.allowed).toBe(true);

    await storeIssuedOtp("alice@example.com", "signin", "123456", t0);

    // 10 seconds later -> blocked with ~20s remaining
    const tooSoon = await checkOtpSendCooldown("alice@example.com", t0 + 10_000);
    expect(tooSoon.allowed).toBe(false);
    expect(tooSoon.retryAfterSec).toBe(OTP_COOLDOWN_SEC - 10);

    // 31 seconds later -> allowed again
    const afterCooldown = await checkOtpSendCooldown("alice@example.com", t0 + 31_000);
    expect(afterCooldown.allowed).toBe(true);
  });

  it("enforces max 5 OTPs per 15-minute window per email", async () => {
    let t = 1_750_000_000_000;
    for (let i = 0; i < 5; i++) {
      const check = await checkOtpSendCooldown("spam@example.com", t);
      expect(check.allowed).toBe(true);
      await storeIssuedOtp("spam@example.com", "reset_password", `12345${i}`, t);
      t += 35_000; // past 30s cooldown each time
    }

    const sixth = await checkOtpSendCooldown("spam@example.com", t);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterSec).toBeGreaterThanOrEqual(30);
  });

  it("locks out after max failed attempts and prevents OTP reuse", async () => {
    const t0 = 1_750_000_000_000;
    await storeIssuedOtp("bob@example.com", "signup", "654321", t0);

    for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) {
      const wrong = await verifyAndConsumeOtp("bob@example.com", "signup", "111111", t0 + 1000);
      expect(wrong.valid).toBe(false);
    }

    // Even the real code must fail once max attempts are exhausted
    const lockedOut = await verifyAndConsumeOtp("bob@example.com", "signup", "654321", t0 + 2000);
    expect(lockedOut.valid).toBe(false);

    // Fresh OTP succeeds once, then cannot be reused
    await storeIssuedOtp("bob@example.com", "signup", "777888", t0 + 40_000);
    const ok = await verifyAndConsumeOtp("bob@example.com", "signup", "777888", t0 + 41_000);
    expect(ok.valid).toBe(true);

    const replay = await verifyAndConsumeOtp("bob@example.com", "signup", "777888", t0 + 42_000);
    expect(replay.valid).toBe(false);
  });
});
