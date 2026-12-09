import { ChatMessage } from "@/types/chat";

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function estimateHistoryTokens(messages: Pick<ChatMessage, "content" | "thinkingContent">[]): number {
  return messages.reduce(
    (sum, m) => sum + estimateTokens(m.content) + estimateTokens(m.thinkingContent ?? "") + 8,
    0
  );
}

/**
 * Keeps the most recent turns that safely fit within ~82% of the model context window
 * while reserving budget for system prompt, RAG chunks, and model response.
 */
export function trimMessagesToContextWindow<T extends { role: string; content: string }>(
  messages: T[],
  contextWindow: number,
  reservedTokens = 8192
): { trimmed: T[]; droppedCount: number; usedTokens: number } {
  const maxHistoryTokens = Math.max(4000, Math.floor(contextWindow * 0.82) - reservedTokens);
  const kept: T[] = [];
  let used = 0;

  for (let i = messages.length - 1; i >= 0; i--) {
    const t = estimateTokens(messages[i].content) + 12;
    if (used + t > maxHistoryTokens && kept.length > 0) {
      break;
    }
    kept.unshift(messages[i]);
    used += t;
  }

  return {
    trimmed: kept,
    droppedCount: messages.length - kept.length,
    usedTokens: used,
  };
}
