import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { encryptSecret, decryptSecret } from "@/lib/security/crypto";
import { assertSafeMcpUrl } from "@/lib/security/ssrf";

describe("Security: AES-256-GCM Encryption & SSRF Protection", () => {
  it("round-trips encrypted MCP tokens without plaintext leakage", () => {
    const secret = "mcp_live_token_987654321";
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it("blocks cloud metadata endpoints and non-HTTP protocols", () => {
    expect(() => assertSafeMcpUrl("http://169.254.169.254/latest/meta-data")).toThrow();
    expect(() => assertSafeMcpUrl("file:///etc/passwd")).toThrow();
    expect(assertSafeMcpUrl("https://mcp.example.com/mcp").hostname).toBe("mcp.example.com");
  });
});
