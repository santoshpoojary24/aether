"use client";

import { useEffect, useState } from "react";
import {
  X,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Download,
  Trash2,
  LogOut,
  User,
  Zap,
  Loader2,
} from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { WRITING_STYLES } from "@/lib/ai/models";
import { GeminiKeyMode, McpApprovalMode, WritingStyleId } from "@/types/chat";
import { createClient } from "@/lib/supabase/client";

export function SettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    writingStyle,
    customStylePrompt,
    customMemory,
    mcpApprovalMode,
    userEmail,
    userFullName,
    setWritingStyle,
    setCustomMemory,
    setMcpApprovalMode,
    setUserFullName,
    availableModels,
    failedModels,
    geminiSurface,
    loadAvailableModels,
    signOut,
  } = useChatStore();

  const [serverStatus, setServerStatus] = useState<{
    google: boolean;
    geminiKeyMode: GeminiKeyMode;
    razorpayBilling: boolean;
    supabase: boolean;
  } | null>(null);
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) =>
        setServerStatus({
          google: Boolean(d.configured?.google),
          geminiKeyMode: d.geminiKeyMode ?? "missing",
          razorpayBilling: Boolean(d.features?.razorpayBilling),
          supabase: Boolean(d.features?.supabase),
        })
      )
      .catch(() => {});

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleTestGemini = async () => {
    setTestingKey(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/gemini/test", { method: "POST" });
      const data = await res.json();
      await loadAvailableModels(false);
      if (data.ok) {
        setTestResult({
          ok: true,
          msg: `Verified ${data.availableModels?.length ?? 0} live Gemini model(s) on ${data.mode} in ${data.latencyMs}ms.`,
        });
      } else {
        setTestResult({
          ok: false,
          msg: data.error || "No Gemini models responded.",
        });
      }
    } catch {
      setTestResult({ ok: false, msg: "Network error testing Gemini API." });
    } finally {
      setTestingKey(false);
    }
  };

  const handleSave = async () => {
    const supabase = createClient();
    if (supabase) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from("profiles")
          .update({
            full_name: userFullName || undefined,
            writing_style: writingStyle,
            custom_style_prompt: customStylePrompt,
            custom_memory: customMemory,
            updated_at: new Date().toISOString(),
          })
          .eq("id", user.id);
      }
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm("Permanently delete your Aether account, chats, projects, and files?")) {
      return;
    }
    setDeleting(true);
    setAccountNotice(null);
    try {
      const res = await fetch("/api/account", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setAccountNotice(data.error || "Could not delete account.");
      } else {
        await signOut();
        onClose();
      }
    } finally {
      setDeleting(false);
    }
  };

  const keyModeLabel =
    serverStatus?.geminiKeyMode === "vertex-express"
      ? "Vertex AI Express Mode (AQ. key detected)"
      : serverStatus?.geminiKeyMode === "ai-studio"
      ? "Google AI Studio (AIza key detected)"
      : "Missing in .env.local";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[86vh] overflow-y-auto rounded-3xl glass-elevated p-6 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold tracking-tight text-2xl">
              Preferences, Gemini Engine & Account
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              Supports both Google AI Studio (AIza...) and Vertex AI Express Mode (AQ....) keys in .env.local.
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Gemini Engine Health & 1-Click Live Test */}
        <section className="space-y-2.5 p-4 rounded-2xl border border-black/10 dark:border-white/10">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
              <ShieldCheck className="w-4 h-4 text-aurora" />
              Server Gemini Connection
            </div>
            <button
              type="button"
              disabled={testingKey}
              onClick={handleTestGemini}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium disabled:opacity-50"
            >
              {testingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              {testingKey ? "Testing..." : "Test Gemini Key"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="font-medium">Gemini API</span>
              {serverStatus?.google ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {keyModeLabel}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-600">
                  <AlertCircle className="w-3.5 h-3.5" /> Not set
                </span>
              )}
            </div>
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="font-medium">Razorpay Billing</span>
              {serverStatus?.razorpayBilling ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                </span>
              ) : (
                <span className="text-[#64748B]">Add keys in .env.local</span>
              )}
            </div>
          </div>

          {testResult && (
            <div
              className={`text-xs px-3 py-2 rounded-xl ${
                testResult.ok
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 text-red-700 dark:text-red-300"
              }`}
            >
              {testResult.msg}
            </div>
          )}

          {availableModels.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <div className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                Live Available Models ({availableModels.length} on {geminiSurface})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableModels.map((m) => (
                  <span
                    key={m.id}
                    className="text-[11px] font-mono px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  >
                    {m.id}{m.latencyMs ? ` · ${m.latencyMs}ms` : ""}
                  </span>
                ))}
              </div>
            </div>
          )}

          {failedModels.length > 0 && (
            <details className="text-[11px] text-[#64748B]">
              <summary className="cursor-pointer hover:text-aurora">
                Hidden / Unavailable models ({failedModels.length})
              </summary>
              <div className="mt-1.5 space-y-1 font-mono">
                {failedModels.slice(0, 6).map((f) => (
                  <div key={`${f.id}-${f.reason}`} className="truncate">
                    {f.id}: {f.reason}
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>

        {/* Writing Style */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
            Response Style
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(Object.keys(WRITING_STYLES) as WritingStyleId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setWritingStyle(id)}
                className={`px-3 py-2.5 rounded-xl text-left text-xs border transition-all ${
                  writingStyle === id
                    ? "border-aurora bg-aurora/10 font-semibold text-aurora"
                    : "border-black/10 dark:border-white/10 hover:border-aurora/40"
                }`}
              >
                {WRITING_STYLES[id].label}
              </button>
            ))}
          </div>
          {writingStyle === "custom" && (
            <textarea
              value={customStylePrompt}
              onChange={(e) => setWritingStyle("custom", e.target.value)}
              rows={2}
              placeholder="Describe your custom tone, formatting, or persona..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            />
          )}
        </section>

        {/* Cross-Chat Personal Memory */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
            Cross-Chat Personal Memory
          </h3>
          <textarea
            value={customMemory}
            onChange={(e) => setCustomMemory(e.target.value)}
            rows={3}
            placeholder="e.g., I build full-stack web apps with Next.js, TypeScript, and Supabase."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
          />
        </section>

        {/* Human-in-the-Loop MCP Approval Policy */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
            MCP Tool Execution Safety
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "ask", label: "Ask Before Running (HITL Recommended)" },
                { id: "auto", label: "Auto-Approve Enabled Tools" },
              ] as Array<{ id: McpApprovalMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMcpApprovalMode(opt.id)}
                className={`px-3 py-2.5 rounded-xl text-left text-xs border transition-all ${
                  mcpApprovalMode === opt.id
                    ? "border-aurora bg-aurora/10 font-semibold text-aurora"
                    : "border-black/10 dark:border-white/10"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Account & GDPR Controls */}
        {userEmail && (
          <section className="space-y-3 pt-2 border-t border-black/10 dark:border-white/10">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" /> Account ({userEmail})
            </h3>
            <input
              value={userFullName}
              onChange={(e) => setUserFullName(e.target.value)}
              placeholder="Display name"
              className="w-full px-3.5 py-2 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            />
            {accountNotice && <p className="text-xs text-red-500">{accountNotice}</p>}
            <div className="flex flex-wrap gap-2">
              <a
                href="/api/account?export=true"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs"
              >
                <Download className="w-3.5 h-3.5" /> Export GDPR Data (JSON)
              </a>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAccount}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" /> {deleting ? "Deleting..." : "Delete Account"}
              </button>
            </div>
          </section>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          {saved && <span className="text-xs text-emerald-600">Saved!</span>}
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-sm font-medium transition-colors"
          >
            Save Preferences
          </button>
        </div>
      </div>
    </div>
  );
}
