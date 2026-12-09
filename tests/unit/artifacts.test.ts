import { describe, it, expect } from "vitest";
import { extractArtifactsFromMessage } from "@/lib/artifacts/parser";
import { computeLineDiff } from "@/lib/artifacts/diff";

describe("Artifacts Parser & Version Line Diff", () => {
  it("extracts XML artifacts and increments versions per identifier", () => {
    const first = extractArtifactsFromMessage(
      '<artifact identifier="calc" type="react" title="Calc">export default function App(){return <div>v1</div>}</artifact>',
      "m1"
    );
    expect(first).toHaveLength(1);
    expect(first[0].version).toBe(1);

    const second = extractArtifactsFromMessage(
      '<artifact identifier="calc" type="react" title="Calc">export default function App(){return <div>v2</div>}</artifact>',
      "m2",
      first
    );
    expect(second[0].version).toBe(2);
  });

  it("computes accurate line additions and removals", () => {
    const diff = computeLineDiff("a\nb\nc", "a\nB\nc\nd");
    expect(diff.some((l) => l.type === "removed" && l.text === "b")).toBe(true);
    expect(diff.some((l) => l.type === "added" && l.text === "B")).toBe(true);
    expect(diff.some((l) => l.type === "added" && l.text === "d")).toBe(true);
  });
});
