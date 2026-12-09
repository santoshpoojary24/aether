"use client";

import { useMemo, useRef } from "react";
import { Marked } from "marked";
import hljs from "highlight.js";
import katex from "katex";
import DOMPurify from "isomorphic-dompurify";
import { ArtifactItem } from "@/types/chat";
import { Sparkles } from "lucide-react";

interface MarkdownRendererProps {
  content: string;
  artifacts?: ArtifactItem[];
  onOpenArtifact?: (identifier: string, version?: number) => void;
  onRunPython?: (code: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderLatexExpressions(markdown: string): string {
  // Protect fenced and inline code from LaTeX substitution
  const codeSlots: string[] = [];
  let safe = markdown.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codeSlots.push(match) - 1;
    return `@@CODE_SLOT_${idx}@@`;
  });

  // Display math $$...$$
  safe = safe.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
    try {
      return `<div class="katex-display-wrap">${katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      })}</div>`;
    } catch {
      return `$$${expr}$$`;
    }
  });

  // Inline math $...$ (avoid currency like $20)
  safe = safe.replace(/(^|[^\\$])\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g, (_m, pre: string, expr: string) => {
    if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) {
      return `${pre}$${expr}$`;
    }
    try {
      return `${pre}${katex.renderToString(expr.trim(), {
        displayMode: false,
        throwOnError: false,
      })}`;
    } catch {
      return `${pre}$${expr}$`;
    }
  });

  return safe.replace(/@@CODE_SLOT_(\d+)@@/g, (_m, idx) => codeSlots[Number(idx)] ?? "");
}

const markedInstance = new Marked({
  breaks: true,
  gfm: true,
  renderer: {
    code({ text, lang }) {
      const language = (lang || "").trim().toLowerCase();
      const highlighted =
        language && hljs.getLanguage(language)
          ? hljs.highlight(text, { language }).value
          : hljs.highlightAuto(text).value;
      const encodedRaw = encodeURIComponent(text);
      const isPython = language === "python" || language === "py";

      return `<div class="aether-code-block" data-code="${encodedRaw}">
        <div class="aether-code-header">
          <span class="aether-code-lang">${escapeHtml(language || "code")}</span>
          <div class="aether-code-actions">
            ${
              isPython
                ? '<button type="button" class="aether-code-btn" data-action="run-python">Run Python</button>'
                : ""
            }
            <button type="button" class="aether-code-btn" data-action="copy-code">Copy</button>
          </div>
        </div>
        <pre><code class="hljs language-${escapeHtml(language || "plaintext")}">${highlighted}</code></pre>
      </div>`;
    },
  },
});

export function MarkdownRenderer({
  content,
  artifacts = [],
  onOpenArtifact,
  onRunPython,
}: MarkdownRendererProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const sanitizedHtml = useMemo(() => {
    const stripped = content.replace(
      /<artifact\s+[^>]+>[\s\S]*?<\/artifact>/gi,
      ""
    );
    const withMath = renderLatexExpressions(stripped);
    const rawHtml = markedInstance.parse(withMath) as string;
    return DOMPurify.sanitize(rawHtml, {
      ADD_TAGS: ["button", "math", "semantics", "mrow", "mi", "mo", "mn", "msup", "msub", "mfrac", "msqrt", "mtext", "annotation"],
      ADD_ATTR: ["data-code", "data-action", "type", "aria-hidden", "style", "class", "xmlns", "encoding"],
      FORBID_TAGS: ["script", "iframe", "object", "embed", "form"],
      FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
    });
  }, [content]);

  const handleContainerClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const btn = target.closest<HTMLButtonElement>("[data-action]");
    if (!btn) return;
    const block = btn.closest<HTMLElement>("[data-code]");
    if (!block) return;
    const rawCode = decodeURIComponent(block.getAttribute("data-code") || "");
    const action = btn.getAttribute("data-action");

    if (action === "copy-code") {
      await navigator.clipboard.writeText(rawCode).catch(() => {});
      const prev = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = prev || "Copy";
      }, 1500);
    } else if (action === "run-python") {
      onRunPython?.(rawCode);
    }
  };

  return (
    <div>
      <div
        ref={containerRef}
        onClick={handleContainerClick}
        className="prose-aether text-[15px] leading-relaxed"
        dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
      />

      {artifacts.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {artifacts.map((art) => (
            <button
              key={art.id}
              type="button"
              onClick={() => onOpenArtifact?.(art.identifier, art.version)}
              className="group flex items-center gap-3 px-4 py-2.5 rounded-2xl glass-elevated hover:border-aurora/50 transition-all text-left shadow-sm"
            >
              <div className="w-8 h-8 rounded-xl bg-aurora/15 text-aurora flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-medium group-hover:text-aurora transition-colors">
                  {art.title}
                </div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] uppercase tracking-wider">
                  {art.type} · v{art.version} · Click to open
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
