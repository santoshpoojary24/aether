import { describe, it, expect } from "vitest";
import { resolveActiveThread } from "@/lib/chat/tree";
import { ChatMessage } from "@/types/chat";

function msg(id: string, parentId: string | null, role: "user" | "assistant", t: number): ChatMessage {
  return {
    id,
    conversationId: "c1",
    parentId,
    role,
    content: `msg-${id}`,
    createdAt: new Date(1_700_000_000_000 + t * 1000).toISOString(),
  };
}

describe("Conversation Tree & Branching", () => {
  it("resolves latest branch by default and switches siblings cleanly", () => {
    const all = [
      msg("u1", null, "user", 1),
      msg("a1", "u1", "assistant", 2),
      msg("a2", "u1", "assistant", 3),
    ];
    const latest = resolveActiveThread(all, {});
    expect(latest.thread.map((m) => m.id)).toEqual(["u1", "a2"]);
    expect(latest.branches["a2"].siblings).toHaveLength(2);
    expect(latest.branches["a2"].activeIndex).toBe(1);

    const switched = resolveActiveThread(all, { u1: "a1" });
    expect(switched.thread.map((m) => m.id)).toEqual(["u1", "a1"]);
    expect(switched.branches["a1"].activeIndex).toBe(0);
  });
});
