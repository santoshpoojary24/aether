"use client";

import { useState } from "react";
import { Brain, ChevronDown, ChevronRight } from "lucide-react";

export function ThinkingBlock({
  content,
  durationMs,
  isStreaming = false,
}: {
  content: string;
  durationMs?: number;
  isStreaming?: boolean;
}) {
  const [expanded, setExpanded] = useState(isStreaming);
  if (!content.trim()) return null;

  const seconds = durationMs ? (durationMs / 1000).toFixed(1) : null;

  return (
    <div className="mb-3 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03] overflow-hidden transition-all duration-300 ease-smooth">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
      >
        <Brain
          className={`w-3.5 h-3.5 text-aurora ${isStreaming ? "animate-pulse" : ""}`}
        />
        <span>
          {isStreaming
            ? "Thinking..."
            : seconds
            ? `Thought for ${seconds}s`
            : "Thinking process"}
        </span>
        <span className="ml-auto">
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </span>
      </button>
      {expanded && (
        <div className="px-4 pb-3 pt-1 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8] whitespace-pre-wrap border-t border-black/5 dark:border-white/5 font-mono max-h-64 overflow-y-auto">
          {content}
        </div>
      )}
    </div>
  );
}
