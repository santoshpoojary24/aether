"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  Globe,
  Loader2,
  Moon,
  Palette,
  Plug,
  Save,
  ShieldCheck,
  Sliders,
  Sun,
  User,
  Zap,
} from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { PROVIDER_DISPLAY_NAMES, WRITING_STYLES } from "@/lib/ai/models";
import { createClient } from "@/lib/supabase/client";
import { AIProvider, McpApprovalMode, WritingStyleId } from "@/types/chat";
import { AetherMark } from "@/components/ui/AetherMark";
import { McpModal } from "@/components/mcp/McpModal";
import { BillingModal } from "@/components/billing/BillingModal";

export function SettingsPageClient() {
  const store = useChatStore();

  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem("aether-theme") as "light" | "dark" | null;
    if (savedTheme) store.setTheme(savedTheme);

    let cleanup = () => {};
    store.hydrateFromSupabase().then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveSettings = async () => {
    const supabase = createClient();
    if (supabase) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from("profiles")
          .update({
            writing_style: store.writingStyle,
            custom_style_prompt: store.customStylePrompt,
            updated_at: new Date().toISOString(),
          })
          .eq("id", user.id);
      }
    }
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const handleTestAllProviders = async () => {
    setTestingKey(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/gemini/test", { method: "POST" });
      const data = await res.json();
      await store.loadAvailableModels(false);
      if (data.ok) {
        const workingProviders = Object.values(
          (data.providerStatuses ?? {}) as Record<string, { working?: boolean }>
        ).filter((p) => p?.working).length;
        setTestResult({
          ok: true,
          msg: `Verified! ${data.availableModels?.length ?? 0} working model(s) across ${workingProviders} provider(s) (${data.latencyMs}ms).`,
        });
      } else {
        setTestResult({
          ok: false,
          msg: data.error || "No configured AI provider keys responded.",
        });
      }
    } catch {
      setTestResult({ ok: false, msg: "Network error while testing AI API keys." });
    } finally {
      setTestingKey(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop px-4 py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AetherMark size={28} />
            <div>
              <h1 className="font-display font-semibold tracking-tight text-2xl sm:text-3xl">
                Settings
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Simple controls for appearance, chat behavior, AI API providers, and MCP safety.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium"
            >
              <User className="w-3.5 h-3.5" /> Profile
            </Link>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Chat
            </Link>
          </div>
        </header>

        {savedToast && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4" /> Settings saved!
          </div>
        )}

        {/* 1. Appearance */}
        <section className="p-6 rounded-3xl glass-elevated space-y-4">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-aurora" />
            <h2 className="font-display font-semibold text-lg">Appearance</h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => store.setTheme("light")}
              className={`flex items-center gap-3 p-4 rounded-2xl border text-left transition-all ${
                store.theme === "light"
                  ? "border-aurora bg-aurora/10"
                  : "border-black/10 dark:border-white/10 hover:border-aurora/40"
              }`}
            >
              <Sun className="w-5 h-5 text-aurora shrink-0" />
              <div>
                <div className="text-sm font-semibold">Light Frost</div>
                <div className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  Clean bright alabaster workspace
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => store.setTheme("dark")}
              className={`flex items-center gap-3 p-4 rounded-2xl border text-left transition-all ${
                store.theme === "dark"
                  ? "border-aurora bg-aurora/10"
                  : "border-black/10 dark:border-white/10 hover:border-aurora/40"
              }`}
            >
              <Moon className="w-5 h-5 text-aurora shrink-0" />
              <div>
                <div className="text-sm font-semibold">Midnight Aurora</div>
                <div className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  Deep slate for low-light focus
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* 2. Chat & AI Preferences */}
        <section className="p-6 rounded-3xl glass-elevated space-y-5">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-aurora" />
            <h2 className="font-display font-semibold text-lg">Chat & Response Style</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {(Object.keys(WRITING_STYLES) as WritingStyleId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => store.setWritingStyle(id)}
                className={`px-3.5 py-2.5 rounded-xl text-left text-xs border transition-all ${
                  store.writingStyle === id
                    ? "border-aurora bg-aurora/10 font-semibold text-aurora"
                    : "border-black/10 dark:border-white/10 hover:border-aurora/40"
                }`}
              >
                {WRITING_STYLES[id].label}
              </button>
            ))}
          </div>

          {store.writingStyle === "custom" && (
            <textarea
              value={store.customStylePrompt}
              onChange={(e) => store.setWritingStyle("custom", e.target.value)}
              rows={2}
              placeholder="Describe how you want Aether to write..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            />
          )}

          {/* Simple Feature Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => store.setEnableThinking(!store.enableThinking)}
              className={`flex items-center justify-between p-3.5 rounded-2xl border text-left transition-all ${
                store.enableThinking
                  ? "border-aurora bg-aurora/10"
                  : "border-black/10 dark:border-white/10"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Brain className="w-4 h-4 text-aurora" />
                <span>
                  <span className="block text-xs font-semibold">Extended Thinking</span>
                  <span className="block text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    Show step-by-step reasoning
                  </span>
                </span>
              </span>
              <span className="text-[11px] font-semibold text-aurora">
                {store.enableThinking ? "ON" : "OFF"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => store.setEnableWebSearch(!store.enableWebSearch)}
              className={`flex items-center justify-between p-3.5 rounded-2xl border text-left transition-all ${
                store.enableWebSearch
                  ? "border-aurora bg-aurora/10"
                  : "border-black/10 dark:border-white/10"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-aurora" />
                <span>
                  <span className="block text-xs font-semibold">Live Web Search</span>
                  <span className="block text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    Ground replies with citations
                  </span>
                </span>
              </span>
              <span className="text-[11px] font-semibold text-aurora">
                {store.enableWebSearch ? "ON" : "OFF"}
              </span>
            </button>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSaveSettings}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-xs font-medium"
            >
              <Save className="w-3.5 h-3.5" /> Save Chat Preferences
            </button>
          </div>
        </section>

        {/* 3. Multi-Provider AI Engine & Working Models */}
        <section className="p-6 rounded-3xl glass-elevated space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-aurora" />
              <h2 className="font-display font-semibold text-lg">AI Providers & Working Models</h2>
            </div>
            <button
              type="button"
              disabled={testingKey}
              onClick={handleTestAllProviders}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium disabled:opacity-50"
            >
              {testingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              {testingKey ? "Testing All Keys..." : "Test All API Keys"}
            </button>
          </div>

          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Every configured key is live-tested. Only models that pass inference appear in the Chat model selector.
          </p>

          {testResult && (
            <div
              className={`text-xs px-3.5 py-2.5 rounded-xl ${
                testResult.ok
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 text-red-700 dark:text-red-300"
              }`}
            >
              {testResult.msg}
            </div>
          )}

          {/* Per-Provider Live Status Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(["google", "cohere", "nvidia", "openrouter", "xkiro", "agnes"] as AIProvider[]).map((prov) => {
              const st = store.providerStatuses[prov];
              const isWorking = Boolean(st?.working);
              const isConfigured = Boolean(st?.configured);
              return (
                <div
                  key={prov}
                  className="p-3 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{PROVIDER_DISPLAY_NAMES[prov]}</span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        isWorking
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : isConfigured
                          ? "bg-red-500/15 text-red-600 dark:text-red-300"
                          : "bg-slate-500/15 text-slate-500"
                      }`}
                    >
                      {isWorking
                        ? `${st?.workingCount ?? 0} live`
                        : isConfigured
                        ? "Failed"
                        : "No key"}
                    </span>
                  </div>
                  {st?.error && !isWorking && (
                    <p className="text-[10px] text-red-600 dark:text-red-400 break-words line-clamp-2">
                      {st.error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {store.availableModels.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                Active Working Models ({store.availableModels.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {store.availableModels.map((m) => (
                  <span
                    key={m.id}
                    className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  >
                    {m.name} {m.latencyMs ? `· ${m.latencyMs}ms` : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 4. MCP Tools Safety */}
        <section className="p-6 rounded-3xl glass-elevated space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Plug className="w-4 h-4 text-aurora" />
              <h2 className="font-display font-semibold text-lg">MCP Tool Safety</h2>
            </div>
            <button
              type="button"
              onClick={() => setMcpOpen(true)}
              className="px-3.5 py-1.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium"
            >
              Manage Servers ({store.mcpServers.length})
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                {
                  id: "ask",
                  title: "Ask before running",
                  desc: "Recommended — approve each tool call in chat",
                },
                {
                  id: "auto",
                  title: "Auto-approve tools",
                  desc: "Run connected MCP tools automatically",
                },
              ] as Array<{ id: McpApprovalMode; title: string; desc: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => store.setMcpApprovalMode(opt.id)}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  store.mcpApprovalMode === opt.id
                    ? "border-aurora bg-aurora/10"
                    : "border-black/10 dark:border-white/10 hover:border-aurora/40"
                }`}
              >
                <div className="text-xs font-semibold">{opt.title}</div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      <McpModal
        open={mcpOpen}
        onClose={() => setMcpOpen(false)}
        onOpenBilling={() => setBillingOpen(true)}
      />
      <BillingModal open={billingOpen} onClose={() => setBillingOpen(false)} />
    </div>
  );
}
