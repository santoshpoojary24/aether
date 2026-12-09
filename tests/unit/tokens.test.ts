import { describe, it, expect } from "vitest";
import { estimateTokens, trimMessagesToContextWindow } from "@/lib/chat/tokens";

describe("Token Estimation & Context Window Trimming", () => {
  it("estimates token counts proportionally to character length", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("hello world!")).toBe(3);
  });

  it("drops oldest messages while keeping latest turns inside context window", () => {
    const big = "x".repeat(4000); // ~1000 tokens each
    const msgs = Array.from({ length: 12 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `${i}:${big}`,
    }));
    const { trimmed, droppedCount } = trimMessagesToContextWindow(msgs, 12000, 4000);
    expect(droppedCount).toBeGreaterThan(0);
    expect(trimmed[trimmed.length - 1].content.startsWith("11:")).toBe(true);
  });
});
