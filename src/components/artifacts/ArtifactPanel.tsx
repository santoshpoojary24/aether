"use client";

import { useEffect, useMemo, useState } from "react";
import DOMPurify from "isomorphic-dompurify";
import { marked } from "marked";
import {
  Code2,
  Copy,
  Check,
  Download,
  Eye,
  RefreshCw,
  X,
  Maximize2,
  Minimize2,
  History,
  Pencil,
  GitCompare,
  Sparkles,
  Save,
} from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { computeLineDiff } from "@/lib/artifacts/diff";

const IMPORT_MAP_JSON = JSON.stringify({
  imports: {
    react: "https://esm.sh/react@18.3.1",
    "react-dom/client": "https://esm.sh/react-dom@18.3.1/client",
    "lucide-react": "https://esm.sh/lucide-react@0.468.0?external=react",
    recharts: "https://esm.sh/recharts@2.13.3?external=react,react-dom",
    "framer-motion": "https://esm.sh/framer-motion@11.15.0?external=react,react-dom",
    d3: "https://esm.sh/d3@7.9.0",
    clsx: "https://esm.sh/clsx@2.1.1",
  },
});

function buildSandboxedSrcDoc(type: string, code: string): string {
  if (type === "html") return code;

  if (type === "svg") {
    return `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#F4F7FB;">${code}</body></html>`;
  }

  if (type === "mermaid") {
    const escaped = code.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<!doctype html>
<html>
<head>
  <script type="module">
    import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
    mermaid.initialize({ startOnLoad: true, theme: 'neutral' });
  </script>
  <style>body{margin:0;padding:24px;display:flex;justify-content:center;background:#F4F7FB;font-family:system-ui,sans-serif;}</style>
</head>
<body><div class="mermaid">${escaped}</div></body>
</html>`;
  }

  if (type === "react") {
    const safeCode = code.replace(/<\/script>/gi, "<\\/script>");
    const hasDefaultReact = /^\s*import\s+React\b/m.test(safeCode);
    const hasAnyReactImport = /from\s+['"]react['"]/.test(safeCode);
    const hasExportDefault = /export\s+default\s+/.test(safeCode);

    const reactHeader = hasAnyReactImport
      ? hasDefaultReact
        ? ""
        : 'import React from "react";\n'
      : 'import React, { useState, useEffect, useMemo, useRef, useCallback, useReducer, useContext, createContext, Fragment } from "react";\n';

    // Transpile TSX/JSX with Babel Standalone into native ES module backed by esm.sh importmap
    const moduleSource = `${reactHeader}${safeCode}${
      hasExportDefault ? "" : "\nexport default typeof App !== 'undefined' ? App : () => null;"
    }`;

    return `<!doctype html>
<html>
<head>
  <script type="importmap">${IMPORT_MAP_JSON}</script>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <style>body{margin:0;background:#F4F7FB;font-family:Inter,system-ui,sans-serif;}</style>
</head>
<body>
  <div id="root"></div>
  <script id="aether-source" type="text/plain">${moduleSource}</script>
  <script type="module">
    import React from "react";
    import { createRoot } from "react-dom/client";
    try {
      const source = document.getElementById("aether-source").textContent;
      const compiled = Babel.transform(source, {
        presets: [["react", { runtime: "classic" }], "typescript"],
        filename: "Artifact.tsx",
      }).code;
      const blob = new Blob([compiled], { type: "text/javascript" });
      const modUrl = URL.createObjectURL(blob);
      const mod = await import(modUrl);
      URL.revokeObjectURL(modUrl);
      const Comp = mod.default;
      if (typeof Comp !== "function") {
        throw new Error("Artifact must export a default React component.");
      }
      createRoot(document.getElementById("root")).render(React.createElement(Comp));
    } catch (err) {
      document.getElementById("root").innerHTML =
        '<pre style="color:#b91c1c;padding:16px;font-size:13px;white-space:pre-wrap;">Render error: ' + err.message + '</pre>';
    }
  </script>
</body>
</html>`;
  }

  return "";
}

export function ArtifactPanel({
  onRequestRefine,
}: {
  onRequestRefine?: (prompt: string) => void;
}) {
  const {
    artifactPanelOpen,
    activeArtifactId,
    activeArtifactVersion,
    artifactsByIdentifier,
    openArtifact,
    saveEditedArtifactVersion,
    closeArtifactPanel,
  } = useChatStore();

  const [view, setView] = useState<"preview" | "code" | "edit" | "diff">("preview");
  const [editDraft, setEditDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  const versions = useMemo(
    () => (activeArtifactId ? artifactsByIdentifier[activeArtifactId] ?? [] : []),
    [activeArtifactId, artifactsByIdentifier]
  );
  const artifact =
    versions.find((v) => v.version === activeArtifactVersion) ??
    versions[versions.length - 1];

  const prevVersion = useMemo(() => {
    if (!artifact || versions.length < 2) return null;
    const idx = versions.findIndex((v) => v.version === artifact.version);
    return idx > 0 ? versions[idx - 1] : versions[0];
  }, [artifact, versions]);

  useEffect(() => {
    if (artifact) setEditDraft(artifact.content);
  }, [artifact]);

  const srcDoc = useMemo(() => {
    if (!artifact) return "";
    return buildSandboxedSrcDoc(artifact.type, artifact.content);
  }, [artifact]);

  const markdownHtml = useMemo(() => {
    if (!artifact || artifact.type !== "markdown") return "";
    return DOMPurify.sanitize(marked.parse(artifact.content) as string);
  }, [artifact]);

  const diffLines = useMemo(() => {
    if (!artifact || !prevVersion) return [];
    return computeLineDiff(prevVersion.content, artifact.content);
  }, [artifact, prevVersion]);

  if (!artifactPanelOpen || !artifact) return null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      html: "html",
      svg: "svg",
      react: "tsx",
      mermaid: "mmd",
      markdown: "md",
      code: "txt",
    };
    const blob = new Blob([artifact.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${artifact.identifier}-v${artifact.version}.${extMap[artifact.type] ?? "txt"}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveEdit = () => {
    if (editDraft !== artifact.content) {
      saveEditedArtifactVersion(artifact.identifier, editDraft);
    }
    setView("preview");
    setRefreshKey((k) => k + 1);
  };

  return (
    <aside
      className={`${
        fullscreen
          ? "fixed inset-4 z-50"
          : "w-full lg:w-[46%] h-full border-l border-black/10 dark:border-white/10"
      } flex flex-col glass-elevated rounded-none lg:rounded-l-2xl overflow-hidden transition-all duration-300 ease-smooth`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-black/10 dark:border-white/10">
        <div className="min-w-0">
          <h3 className="text-sm font-medium truncate">{artifact.title}</h3>
          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
            <span className="uppercase tracking-wider">{artifact.type}</span>
            {versions.length > 1 && (
              <div className="flex items-center gap-1">
                <History className="w-3 h-3" />
                {versions.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => openArtifact(artifact.identifier, v.version)}
                    className={`px-1.5 py-0.5 rounded-md transition-colors ${
                      v.version === artifact.version
                        ? "bg-aurora text-white font-semibold"
                        : "hover:bg-black/5 dark:hover:bg-white/10"
                    }`}
                  >
                    v{v.version}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <div className="flex rounded-lg bg-black/5 dark:bg-white/10 p-0.5 mr-1">
            <button
              type="button"
              onClick={() => setView("preview")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-all ${
                view === "preview" ? "bg-white dark:bg-midnight-800 shadow-sm" : "text-[#475569] dark:text-[#94A3B8]"
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Preview
            </button>
            <button
              type="button"
              onClick={() => setView("code")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-all ${
                view === "code" ? "bg-white dark:bg-midnight-800 shadow-sm" : "text-[#475569] dark:text-[#94A3B8]"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" /> Code
            </button>
            <button
              type="button"
              onClick={() => setView("edit")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-all ${
                view === "edit" ? "bg-white dark:bg-midnight-800 shadow-sm" : "text-[#475569] dark:text-[#94A3B8]"
              }`}
            >
              <Pencil className="w-3.5 h-3.5" /> Edit
            </button>
            {versions.length > 1 && (
              <button
                type="button"
                onClick={() => setView("diff")}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-all ${
                  view === "diff" ? "bg-white dark:bg-midnight-800 shadow-sm" : "text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" /> Diff
              </button>
            )}
          </div>

          {onRequestRefine && (
            <button
              type="button"
              onClick={() =>
                onRequestRefine(
                  `Please refine the "${artifact.title}" artifact (identifier: ${artifact.identifier}, v${artifact.version}): `
                )
              }
              title="Ask AI to refine this artifact"
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-aurora"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            title="Reload Sandbox"
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            title="Copy Code"
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            title="Download Artifact"
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            title="Toggle Fullscreen"
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={closeArtifactPanel}
            title="Close Panel"
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sandboxed Body */}
      <div className="flex-1 overflow-auto bg-[#F4F7FB] dark:bg-[#0C1220] flex flex-col">
        {view === "edit" ? (
          <div className="flex-1 flex flex-col">
            <textarea
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full p-4 font-mono text-xs leading-relaxed bg-[#0F1624] text-[#F1F5F9] outline-none resize-none"
            />
            <div className="px-4 py-2.5 border-t border-black/10 dark:border-white/10 flex items-center justify-between bg-[#F4F7FB] dark:bg-[#0F1624]">
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                Saving creates v{versions.length + 1} so you can compare diffs anytime.
              </span>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium"
              >
                <Save className="w-3.5 h-3.5" /> Apply & Preview
              </button>
            </div>
          </div>
        ) : view === "diff" && prevVersion ? (
          <div className="p-3 font-mono text-xs space-y-0.5">
            <div className="px-2 pb-2 text-[11px] text-[#475569] dark:text-[#94A3B8]">
              Comparing v{prevVersion.version} → v{artifact.version}
            </div>
            {diffLines.map((line, i) => (
              <div
                key={i}
                className={`px-2 py-0.5 rounded whitespace-pre-wrap ${
                  line.type === "added"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : line.type === "removed"
                    ? "bg-red-500/15 text-red-700 dark:text-red-300"
                    : "text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                <span className="inline-block w-4 select-none opacity-60">
                  {line.type === "added" ? "+" : line.type === "removed" ? "-" : " "}
                </span>
                {line.text}
              </div>
            ))}
          </div>
        ) : view === "code" || artifact.type === "code" ? (
          <pre className="p-4 text-xs font-mono leading-relaxed whitespace-pre-wrap text-[#0F172A] dark:text-[#E2E8F0]">
            {artifact.content}
          </pre>
        ) : artifact.type === "markdown" ? (
          <div
            className="p-6 prose-aether max-w-none"
            dangerouslySetInnerHTML={{ __html: markdownHtml }}
          />
        ) : (
          /* Origin-isolated iframe: scripts enabled without same-origin cookie/DOM access */
          <iframe
            key={`${artifact.id}-${refreshKey}`}
            title={artifact.title}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className="w-full h-full border-0 bg-white flex-1"
          />
        )}
      </div>
    </aside>
  );
}
