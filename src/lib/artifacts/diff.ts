export interface DiffLine {
  type: "same" | "added" | "removed";
  text: string;
  oldLine?: number;
  newLine?: number;
}

/**
 * Computes a clean LCS-based line-by-line diff between two artifact versions.
 */
export function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const m = a.length;
  const n = b.length;

  // Guard very large files with linear fallback
  if (m * n > 250_000) {
    return [
      ...a.map((text, idx) => ({ type: "removed" as const, text, oldLine: idx + 1 })),
      ...b.map((text, idx) => ({ type: "added" as const, text, newLine: idx + 1 })),
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: "same", text: a[i], oldLine: i + 1, newLine: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: "removed", text: a[i], oldLine: i + 1 });
      i++;
    } else {
      result.push({ type: "added", text: b[j], newLine: j + 1 });
      j++;
    }
  }
  while (i < m) {
    result.push({ type: "removed", text: a[i], oldLine: i + 1 });
    i++;
  }
  while (j < n) {
    result.push({ type: "added", text: b[j], newLine: j + 1 });
    j++;
  }
  return result;
}
