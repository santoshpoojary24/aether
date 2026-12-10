import { describe, it, expect, vi } from "vitest";
import crypto from "crypto";

vi.mock("server-only", () => ({}));

import { buildGeminiEndpoint, detectGeminiKeyMode } from "@/lib/ai/gemini-config";
import {
  buildGeminiTools,
  buildRealtimeGroundingInstruction,
  extractGroundingCitations,
} from "@/lib/ai/grounding";
import {
  verifyRazorpayOrderSignature,
  verifyRazorpaySubscriptionSignature,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay/client";

describe("Gemini API Key Auto-Routing (AI Studio & Vertex AI Express AQ.)", () => {
  it("detects AQ. keys as Vertex AI Express Mode and targets aiplatform.googleapis.com", () => {
    const fakeAqKey = "AQ.test_vertex_express_key_12345";
    expect(detectGeminiKeyMode(fakeAqKey)).toBe("vertex-express");

    const target = buildGeminiEndpoint("gemini-2.5-flash", "streamGenerateContent", fakeAqKey);
    expect(target.mode).toBe("vertex-express");
    expect(target.url).toBe(
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:streamGenerateContent?alt=sse"
    );
    expect(target.headers["x-goog-api-key"]).toBe(fakeAqKey);
  });

  it("detects AIza keys as Google AI Studio and targets generativelanguage.googleapis.com", () => {
    const fakeStudioKey = "AIzaSyTestStudioKey12345";
    expect(detectGeminiKeyMode(fakeStudioKey)).toBe("ai-studio");

    const target = buildGeminiEndpoint("gemini-2.5-flash", "generateContent", fakeStudioKey);
    expect(target.mode).toBe("ai-studio");
    expect(target.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
    );
    expect(target.headers["x-goog-api-key"]).toBe(fakeStudioKey);
  });
});

describe("Gemini Grounding with Google Search", () => {
  it("enables { googleSearch: {} } by default in tools config", () => {
    const tools = buildGeminiTools({});
    expect(tools).toEqual([{ googleSearch: {} }]);

    const disabled = buildGeminiTools({ enableGoogleSearch: false });
    expect(disabled).toEqual([]);
  });

  it("generates real-time system instruction covering time-sensitive queries", () => {
    const instr = buildRealtimeGroundingInstruction(new Date("2026-12-10T00:00:00Z"));
    expect(instr).toContain("December 10, 2026");
    expect(instr).toMatch(/current leaders/i);
    expect(instr).toMatch(/news/i);
    expect(instr).toMatch(/prices/i);
    expect(instr).toMatch(/recent events/i);
  });

  it("extracts and deduplicates source links from groundingChunks with safe empty fallbacks", () => {
    expect(extractGroundingCitations(undefined)).toEqual([]);
    expect(extractGroundingCitations(null)).toEqual([]);
    expect(extractGroundingCitations({})).toEqual([]);
    expect(extractGroundingCitations({ groundingChunks: [{}] })).toEqual([]);

    const citations = extractGroundingCitations({
      groundingChunks: [
        { web: { uri: "https://www.reuters.com/world/news-1", title: "Reuters Update" } },
        { web: { uri: "https://www.reuters.com/world/news-1", title: "Duplicate Link" } },
        { web: { uri: "https://apnews.com/article/2", title: "" } },
        { web: null },
      ],
    });

    expect(citations).toEqual([
      {
        title: "Reuters Update",
        url: "https://www.reuters.com/world/news-1",
        source: "reuters.com",
      },
      {
        title: "apnews.com",
        url: "https://apnews.com/article/2",
        source: "apnews.com",
      },
    ]);
  });
});

describe("Razorpay Timing-Safe HMAC-SHA256 Signature Verification", () => {
  const secret = "rzp_test_secret_987654";

  it("verifies valid Razorpay order signatures and rejects tampered payloads", () => {
    const sig = crypto.createHmac("sha256", secret).update("order_123|pay_456").digest("hex");
    expect(verifyRazorpayOrderSignature("order_123", "pay_456", sig, secret)).toBe(true);
    expect(verifyRazorpayOrderSignature("order_123", "pay_999", sig, secret)).toBe(false);
  });

  it("verifies valid Razorpay subscription signatures", () => {
    const sig = crypto.createHmac("sha256", secret).update("pay_456|sub_789").digest("hex");
    expect(verifyRazorpaySubscriptionSignature("pay_456", "sub_789", sig, secret)).toBe(true);
    expect(verifyRazorpaySubscriptionSignature("pay_456", "sub_000", sig, secret)).toBe(false);
  });

  it("verifies raw webhook body HMAC signatures", () => {
    const raw = JSON.stringify({ event: "order.paid" });
    const sig = crypto.createHmac("sha256", "whsec_rzp").update(raw).digest("hex");
    expect(verifyRazorpayWebhookSignature(raw, sig, "whsec_rzp")).toBe(true);
    expect(verifyRazorpayWebhookSignature(raw + " ", sig, "whsec_rzp")).toBe(false);
  });
});
