"use client";

import { useEffect, useState } from "react";
import { Play, RotateCcw, Terminal, X, Loader2, FileSpreadsheet } from "lucide-react";
import {
  PythonExecutionResult,
  resetPythonSandbox,
  runPythonInSandbox,
  SandboxFile,
} from "@/lib/sandbox/pyodide-runner";

const DEFAULT_SNIPPET = `import math
import matplotlib.pyplot as plt

x = [i * 0.25 for i in range(40)]
y = [math.sin(v) * math.exp(-v * 0.12) for v in x]

print(f"Computed {len(x)} points, peak = {max(y):.4f}")
plt.figure(figsize=(6, 3))
plt.plot(x, y, color="#4F46E5", linewidth=2.2)
plt.title("Damped Oscillation (Pyodide WASM)")
plt.grid(alpha=0.25)
plt.show()
`;

export function PythonSandboxModal({
  open,
  initialCode,
  mountedFiles = [],
  onClose,
}: {
  open: boolean;
  initialCode?: string;
  mountedFiles?: SandboxFile[];
  onClose: () => void;
}) {
  const [code, setCode] = useState(initialCode || DEFAULT_SNIPPET);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PythonExecutionResult | null>(null);

  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await runPythonInSandbox(code, mountedFiles);
      setResult(res);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[88vh] overflow-hidden rounded-3xl glass-elevated shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/10 dark:border-white/10">
          <div>
            <h2 className="font-display font-semibold tracking-tight text-xl flex items-center gap-2">
              <Terminal className="w-5 h-5 text-aurora" /> Python Analysis Sandbox (Pyodide WASM)
            </h2>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              Executes isolated Python 3, NumPy, Pandas, and Matplotlib inside a Web Worker.
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {mountedFiles.length > 0 && (
          <div className="px-5 py-2 border-b border-black/5 dark:border-white/5 flex flex-wrap items-center gap-2 text-[11px]">
            <FileSpreadsheet className="w-3.5 h-3.5 text-aurora" />
            <span className="text-[#475569]">Mounted in /data/:</span>
            {mountedFiles.map((f) => (
              <code key={f.name} className="px-2 py-0.5 rounded bg-black/5 dark:bg-white/10">
                /data/{f.name.replace(/[^a-zA-Z0-9._-]/g, "_")}
              </code>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 flex-1 min-h-0 overflow-hidden">
          <div className="flex flex-col border-b lg:border-b-0 lg:border-r border-black/10 dark:border-white/10">
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="flex-1 min-h-[260px] p-4 font-mono text-xs leading-relaxed bg-[#0F1624] text-[#F1F5F9] outline-none resize-none"
            />
            <div className="px-4 py-2.5 flex items-center justify-between bg-[#F4F7FB] dark:bg-[#0F1624] border-t border-black/10 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  resetPythonSandbox();
                  setResult(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs text-[#475569] hover:text-aurora"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Worker
              </button>
              <button
                type="button"
                disabled={running}
                onClick={handleRun}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium disabled:opacity-50"
              >
                {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                {running ? "Running Python..." : "Run Code"}
              </button>
            </div>
          </div>

          <div className="p-4 overflow-y-auto space-y-3 bg-[#F4F7FB] dark:bg-[#090D16]">
            {!result ? (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Click <strong>Run Code</strong> to execute Python locally in your browser (first run loads the Pyodide runtime).
              </p>
            ) : (
              <>
                <div className="text-[11px] font-mono text-[#475569]">
                  Completed in {result.durationMs}ms
                </div>
                {result.stdout && (
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#475569] mb-1">
                      stdout
                    </div>
                    <pre className="p-3 rounded-xl bg-black/5 dark:bg-white/5 text-xs font-mono whitespace-pre-wrap">
                      {result.stdout}
                    </pre>
                  </div>
                )}
                {result.stderr && (
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-red-500 mb-1">
                      stderr
                    </div>
                    <pre className="p-3 rounded-xl bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-mono whitespace-pre-wrap">
                      {result.stderr}
                    </pre>
                  </div>
                )}
                {result.images.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#475569]">
                      Generated Plots
                    </div>
                    {result.images.map((img, i) => (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        key={i}
                        src={img}
                        alt={`Python chart ${i + 1}`}
                        className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-white"
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
