"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Box,
  Brain,
  CheckCircle2,
  ChevronDown,
  Globe,
  Loader2,
  Moon,
  Palette,
  Plug,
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
import { BuiltIn3DPreset, MODEL_3D_PRESETS } from "@/components/three/Model3DViewer";

function ToggleSwitch({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-gradient-to-r from-[#4F46E5] to-[#06B6D4]" : "bg-black/15 dark:bg-white/15"
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-5" : "translate-x-1"
        }`}
      />
    </span>
  );
}

export function SettingsPageClient() {
  const store = useChatStore();

  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [default3dPreset, setDefault3dPreset] = useState<BuiltIn3DPreset>("crystal");
  const [showProviderDetails, setShowProviderDetails] = useState(false);
  const [showAdvancedTools, setShowAdvancedTools] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem("aether-theme") as "light" | "dark" | null;
    if (savedTheme) store.setTheme(savedTheme);

    const saved3d = localStorage.getItem("aether-3d-preset") as BuiltIn3DPreset | null;
    if (saved3d && ["crystal", "solar", "dna", "atom"].includes(saved3d)) {
      setDefault3dPreset(saved3d);
    }

    let cleanup = () => {};
    store.hydrateFromSupabase().then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flashSaved = (label = "Saved") => {
    setSavedToast(label);
    setTimeout(() => setSavedToast(null), 1800);
  };

  const persistWritingStyle = async (style: WritingStyleId, customPrompt?: string) => {
    store.setWritingStyle(style, customPrompt);
    const supabase = createClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from("profiles")
          .update({
            writing_style: style,
            custom_style_prompt: customPrompt ?? store.customStylePrompt,
            updated_at: new Date().toISOString(),
          })
          .eq("id", user.id);
      }
    }
    flashSaved("Style updated");
  };

  const handleSelect3dPreset = (preset: BuiltIn3DPreset) => {
    setDefault3dPreset(preset);
    localStorage.setItem("aether-3d-preset", preset);
    flashSaved("3D default updated");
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
          msg: `${data.availableModels?.length ?? 0} live AI model(s) ready across ${workingProviders} provider(s).`,
        });
      } else {
        setTestResult({
          ok: false,
          msg: data.error || "No configured AI provider keys responded.",
        });
        setShowProviderDetails(true);
      }
    } catch {
      setTestResult({ ok: false, msg: "Could not reach server to test models." });
    } finally {
      setTestingKey(false);
    }
  };

  const workingProviderCount = Object.values(store.providerStatuses).filter(
    (s) => s?.working
  ).length;

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop px-4 py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Clean Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-1">
          <div className="flex items-center gap-3">
            <AetherMark size={28} />
            <div>
              <h1 className="font-display font-semibold tracking-tight text-2xl">Settings</h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Every change saves automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> {savedToast}
              </span>
            )}
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium transition-colors"
            >
              <User className="w-3.5 h-3.5" /> Profile
            </Link>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white text-xs font-medium shadow-sm hover:opacity-95 transition-opacity"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Chat
            </Link>
          </div>
        </header>

        {/* 1. Appearance */}
        <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-3.5">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-aurora" />
            <h2 className="font-display font-semibold text-base">Appearance</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                store.setTheme("light");
                flashSaved("Light theme");
              }}
              className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                store.theme === "light"
                  ? "border-aurora bg-aurora/10 shadow-sm"
                  : "border-black/10 dark:border-white/10 hover:border-aurora/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-white shadow-sm border border-black/10 flex items-center justify-center shrink-0">
                <Sun className="w-4 h-4 text-amber-500" />
              </div>
              <div>
                <div className="text-sm font-semibold">Light</div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  Bright &amp; crisp
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                store.setTheme("dark");
                flashSaved("Dark theme");
              }}
              className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                store.theme === "dark"
                  ? "border-aurora bg-aurora/10 shadow-sm"
                  : "border-black/10 dark:border-white/10 hover:border-aurora/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-[#0F172A] border border-white/15 flex items-center justify-center shrink-0">
                <Moon className="w-4 h-4 text-cyan-400" />
              </div>
              <div>
                <div className="text-sm font-semibold">Dark</div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  Easy on the eyes
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* 2. Knowledge & Chat Experience */}
        <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-5">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-aurora" />
            <h2 className="font-display font-semibold text-base">Answer Style &amp; Defaults</h2>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
              How should Aether write answers?
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.keys(WRITING_STYLES) as WritingStyleId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => persistWritingStyle(id)}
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
          </div>

          {store.writingStyle === "custom" && (
            <textarea
              value={store.customStylePrompt}
              onChange={(e) => store.setWritingStyle("custom", e.target.value)}
              onBlur={() => persistWritingStyle("custom", store.customStylePrompt)}
              rows={2}
              placeholder="Example: Explain like a friendly professor using short analogies."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            />
          )}

          {/* Clean Visual Toggle Rows */}
          <div className="divide-y divide-black/5 dark:divide-white/5 border-t border-black/5 dark:border-white/5 pt-2">
            <button
              type="button"
              onClick={() => {
                store.setEnableWebSearch(!store.enableWebSearch);
                flashSaved("Search updated");
              }}
              className="w-full flex items-center justify-between gap-4 py-3 text-left"
            >
              <span className="flex items-center gap-3">
                <Globe className="w-4 h-4 text-aurora shrink-0" />
                <span>
                  <span className="block text-sm font-medium">Live Web Search</span>
                  <span className="block text-xs text-[#475569] dark:text-[#94A3B8]">
                    Always check up-to-date news, leaders, and facts online
                  </span>
                </span>
              </span>
              <ToggleSwitch checked={store.enableWebSearch} />
            </button>

            <button
              type="button"
              onClick={() => {
                store.setEnableThinking(!store.enableThinking);
                flashSaved("Thinking updated");
              }}
              className="w-full flex items-center justify-between gap-4 py-3 text-left"
            >
              <span className="flex items-center gap-3">
                <Brain className="w-4 h-4 text-aurora shrink-0" />
                <span>
                  <span className="block text-sm font-medium">Step-by-Step Thinking</span>
                  <span className="block text-xs text-[#475569] dark:text-[#94A3B8]">
                    Show reasoning steps for complex questions
                  </span>
                </span>
              </span>
              <ToggleSwitch checked={store.enableThinking} />
            </button>
          </div>
        </section>

        {/* 3. Default 3D Studio Model */}
        <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-3.5">
          <div className="flex items-center gap-2">
            <Box className="w-4 h-4 text-aurora" />
            <h2 className="font-display font-semibold text-base">3D Model Studio</h2>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Choose which interactive 3D model opens first in Chat (you can always upload your own .GLB, .OBJ, or .STL file anytime).
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {MODEL_3D_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect3dPreset(item.id)}
                className={`p-3 rounded-2xl border text-left transition-all ${
                  default3dPreset === item.id
                    ? "border-aurora bg-aurora/10"
                    : "border-black/10 dark:border-white/10 hover:border-aurora/40"
                }`}
              >
                <div className="text-xs font-semibold">{item.label}</div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                  {item.subtitle}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* 4. AI Models Health (Simple Summary + Collapsible Provider Details) */}
        <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-aurora" />
              <div>
                <h2 className="font-display font-semibold text-base">AI Models</h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  {store.availableModels.length > 0
                    ? `${store.availableModels.length} live model(s) ready across ${Math.max(1, workingProviderCount)} provider(s)`
                    : "Click Refresh to test your configured API keys"}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={testingKey}
              onClick={handleTestAllProviders}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium disabled:opacity-50 transition-colors"
            >
              {testingKey ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              {testingKey ? "Checking..." : "Test & Refresh"}
            </button>
          </div>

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

          {store.availableModels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {store.availableModels.map((m) => (
                <span
                  key={m.id}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                >
                  {m.name}
                </span>
              ))}
            </div>
          )}

          <div className="pt-1 border-t border-black/5 dark:border-white/5">
            <button
              type="button"
              onClick={() => setShowProviderDetails((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:text-aurora transition-colors"
            >
              <span>Provider Connection Details</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  showProviderDetails ? "rotate-180" : ""
                }`}
              />
            </button>

            {showProviderDetails && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(["google", "cohere", "nvidia", "openrouter", "xkiro", "agnes"] as AIProvider[]).map(
                  (prov) => {
                    const st = store.providerStatuses[prov];
                    const isWorking = Boolean(st?.working);
                    const isConfigured = Boolean(st?.configured);
                    return (
                      <div
                        key={prov}
                        className="p-3 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">
                            {PROVIDER_DISPLAY_NAMES[prov]}
                          </span>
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
                              ? `${st?.workingCount ?? 0} ready`
                              : isConfigured
                              ? "Unavailable"
                              : "Not set"}
                          </span>
                        </div>
                        {st?.error && !isWorking && (
                          <p className="text-[10px] text-red-600 dark:text-red-400 break-words line-clamp-2">
                            {st.error}
                          </p>
                        )}
                      </div>
                    );
                  }
                )}
              </div>
            )}
          </div>
        </section>

        {/* 5. Optional Connected Tools (Collapsed by default for simplicity) */}
        <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-3">
          <button
            type="button"
            onClick={() => setShowAdvancedTools((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <span className="flex items-center gap-2">
              <Plug className="w-4 h-4 text-aurora" />
              <span>
                <span className="block font-display font-semibold text-base">
                  Advanced Tools (Optional)
                </span>
                <span className="block text-xs text-[#475569] dark:text-[#94A3B8]">
                  Manage external MCP connectors ({store.mcpServers.length} connected)
                </span>
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#64748B] transition-transform ${
                showAdvancedTools ? "rotate-180" : ""
              }`}
            />
          </button>

          {showAdvancedTools && (
            <div className="pt-3 border-t border-black/5 dark:border-white/5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      id: "ask",
                      title: "Ask before running",
                      desc: "Recommended — approve each action",
                    },
                    {
                      id: "auto",
                      title: "Auto-approve tools",
                      desc: "Run connected tools automatically",
                    },
                  ] as Array<{ id: McpApprovalMode; title: string; desc: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      store.setMcpApprovalMode(opt.id);
                      flashSaved("Tool safety updated");
                    }}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      store.mcpApprovalMode === opt.id
                        ? "border-aurora bg-aurora/10"
                        : "border-black/10 dark:border-white/10"
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.title}</div>
                    <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMcpOpen(true)}
                className="px-4 py-2 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium transition-colors"
              >
                Open MCP Connector Manager
              </button>
            </div>
          )}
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
