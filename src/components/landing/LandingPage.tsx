"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Brain,
  Check,
  Code2,
  Cpu,
  Database,
  Mic,
  Moon,
  Plug,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { BILLING_PLANS, TOKEN_PACK_1M } from "@/lib/razorpay/plans";
import { MODEL_CATALOG } from "@/lib/ai/models";
import { AetherMark } from "@/components/ui/AetherMark";
import { Aether3DScene } from "@/components/landing/Aether3DScene";
import { TiltCard3D } from "@/components/landing/TiltCard3D";
import { RevealOnScroll } from "@/components/landing/RevealOnScroll";
import { PlanTier } from "@/types/chat";

type PreviewTab = "chat" | "artifact" | "mcp" | "python";

const CHAPTERS = [
  { id: "hero", label: "Overview" },
  { id: "workspace", label: "Workspace" },
  { id: "features", label: "Capabilities" },
  { id: "gemini", label: "Gemini Models" },
  { id: "pricing", label: "Pricing (₹)" },
];

export function LandingPage() {
  const [dark, setDark] = useState(true);
  const [scrollPct, setScrollPct] = useState(0);
  const [activeChapter, setActiveChapter] = useState("hero");
  const [previewTab, setPreviewTab] = useState<PreviewTab>("chat");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("aether-theme");
    // Default landing page to Midnight Aurora dark mode for maximum 3D depth unless user chose light
    const isDark = saved ? saved === "dark" : true;
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);

    const supabase = createClient();
    if (supabase) {
      supabase.auth.getUser().then(({ data }) => {
        if (data.user?.email) setSignedInEmail(data.user.email);
      });
    }

    const onScroll = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / max));
      setScrollPct(ratio);

      for (const ch of [...CHAPTERS].reverse()) {
        const el = document.getElementById(ch.id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.42) {
          setActiveChapter(ch.id);
          break;
        }
      }
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("aether-theme", next ? "dark" : "light");
  };

  // Smooth scroll-linked 3D tilt angle for the Workspace Showcase deck
  const showcaseTiltDeg = Math.max(0, 16 - scrollPct * 58);

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#F4F7FB] dark:bg-[#090D16] text-[#0F172A] dark:text-[#F1F5F9] aurora-backdrop selection:bg-aurora/30">
      {/* Live GPU Three.js Scrolling 3D Canvas */}
      <Aether3DScene dark={dark} />

      {/* Top Scroll Progress Bar */}
      <div className="fixed top-0 left-0 right-0 z-50 h-[3px] bg-black/5 dark:bg-white/5">
        <div
          style={{ width: `${Math.round(scrollPct * 100)}%` }}
          className="h-full bg-gradient-to-r from-[#4F46E5] via-[#06B6D4] to-[#818CF8] transition-[width] duration-100"
        />
      </div>

      {/* Floating Right-Side Scroll Chapter Rail (Desktop) */}
      <nav
        aria-label="Section progress"
        className="hidden xl:flex fixed right-6 top-1/2 -translate-y-1/2 z-40 flex-col gap-3"
      >
        {CHAPTERS.map((ch) => {
          const active = activeChapter === ch.id;
          return (
            <a
              key={ch.id}
              href={`#${ch.id}`}
              className="group flex items-center justify-end gap-2.5 text-right"
            >
              <span
                className={`text-[11px] font-medium transition-all ${
                  active
                    ? "opacity-100 text-aurora translate-x-0"
                    : "opacity-0 group-hover:opacity-80 translate-x-1 text-[#64748B]"
                }`}
              >
                {ch.label}
              </span>
              <span
                className={`block rounded-full transition-all duration-300 ${
                  active
                    ? "w-3 h-3 bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] shadow-[0_0_12px_rgba(79,70,229,0.8)]"
                    : "w-2 h-2 bg-black/20 dark:bg-white/25 group-hover:bg-aurora"
                }`}
              />
            </a>
          );
        })}
      </nav>

      {/* Sticky Glassmorphic Header */}
      <header className="sticky top-0 z-40 px-4 sm:px-6 pt-3">
        <div className="max-w-6xl mx-auto px-4 sm:px-5 py-2.5 rounded-2xl glass-elevated shadow-lg flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <AetherMark size={26} />
            <span className="font-display font-semibold tracking-tight text-lg">Aether AI</span>
          </Link>

          <div className="hidden md:flex items-center gap-6 text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
            <a href="#workspace" className="hover:text-aurora transition-colors">
              Workspace
            </a>
            <a href="#features" className="hover:text-aurora transition-colors">
              Capabilities
            </a>
            <a href="#gemini" className="hover:text-aurora transition-colors">
              Gemini Models
            </a>
            <a href="#pricing" className="hover:text-aurora transition-colors">
              Pricing
            </a>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              title="Toggle Light / Dark theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {signedInEmail ? (
              <Link
                href="/chat"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-xs font-semibold shadow-sm transition-all"
              >
                Open Workspace <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-3.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs font-medium transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  Get Started <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Foreground Scrollable Chapters */}
      <main className="relative z-10">
        {/* ============================================================ */}
        {/* CHAPTER 1: HERO SECTION                                      */}
        {/* ============================================================ */}
        <section
          id="hero"
          className="min-h-[92vh] max-w-6xl mx-auto px-4 sm:px-6 pt-16 pb-20 flex flex-col items-center justify-center text-center"
        >
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full glass-elevated text-xs font-medium mb-7 animate-float-slow">
            <Sparkles className="w-3.5 h-3.5 text-aurora" />
            <span>Google Gemini · MCP Tools · Supabase RAG · Pyodide · Razorpay</span>
          </div>

          <h1 className="font-display font-bold tracking-tight text-4xl sm:text-6xl lg:text-7xl max-w-4xl leading-[1.06]">
            Your next-gen AI workspace,{" "}
            <span className="bg-gradient-to-r from-[#4F46E5] via-[#06B6D4] to-[#818CF8] bg-clip-text text-transparent animate-aurora-text">
              sculpted in 3D.
            </span>
          </h1>

          <p className="mt-6 text-sm sm:text-lg text-[#475569] dark:text-[#94A3B8] max-w-2xl leading-relaxed">
            Chat with live-verified Google Gemini models, compile interactive React & Mermaid Artifacts, run real Python in-browser, connect MCP tools with human-in-the-loop approval, and speak live with real-time camera vision.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              href={signedInEmail ? "/chat" : "/signup"}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-sm font-semibold shadow-[0_12px_36px_rgba(79,70,229,0.38)] transition-all"
            >
              {signedInEmail ? "Enter Aether Workspace" : "Get Started Free"}
              <ArrowRight className="w-4 h-4" />
            </Link>

            {!signedInEmail && (
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl glass-elevated hover:border-aurora text-sm font-semibold transition-all"
              >
                Sign In with Google
              </Link>
            )}

            <Link
              href="/chat"
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl border border-black/10 dark:border-white/15 hover:border-aurora text-sm font-medium transition-all"
            >
              Try Guest Mode
            </Link>
          </div>

          {/* Floating Telemetry Stat Pills */}
          <div className="mt-14 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl w-full">
            {[
              { value: "2M", label: "Max Context Window" },
              { value: "250K", label: "Free Daily Tokens" },
              { value: "WASM", label: "In-Browser Python" },
              { value: "HITL", label: "Safe MCP Tooling" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="p-3.5 rounded-2xl glass-panel text-center"
              >
                <div className="font-display font-bold text-xl sm:text-2xl text-aurora">
                  {stat.value}
                </div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          {/* Scroll Cue */}
          <a
            href="#workspace"
            aria-label="Scroll to explore"
            className="mt-14 flex flex-col items-center gap-2 text-[11px] uppercase tracking-widest text-[#64748B] hover:text-aurora transition-colors"
          >
            <span>Scroll to explore</span>
            <span className="w-5 h-8 rounded-full border border-current flex justify-center pt-1.5">
              <span className="w-1 h-2 rounded-full bg-current animate-scroll-wheel" />
            </span>
          </a>
        </section>

        {/* ============================================================ */}
        {/* CHAPTER 2: 3D SCROLL-TILTING WORKSPACE SHOWCASE              */}
        {/* ============================================================ */}
        <section id="workspace" className="max-w-6xl mx-auto px-4 sm:px-6 py-24">
          <RevealOnScroll className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-aurora">
              Interactive Workspace
            </span>
            <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
              Everything you build, side by side.
            </h2>
            <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
              Switch tabs below to preview Aether&apos;s glassmorphic chat stream, live React Artifacts, HITL MCP approvals, and Python WASM sandbox.
            </p>
          </RevealOnScroll>

          <div className="perspective-1200">
            <div
              style={{
                transform: `rotateX(${showcaseTiltDeg.toFixed(2)}deg)`,
                transition: "transform 180ms ease-out",
              }}
              className="rounded-3xl glass-elevated shadow-[0_30px_90px_rgba(15,23,42,0.28)] overflow-hidden border border-black/10 dark:border-white/15"
            >
              {/* Mock Window Bar + Interactive Preview Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03]">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-400/80" />
                  <span className="w-3 h-3 rounded-full bg-amber-400/80" />
                  <span className="w-3 h-3 rounded-full bg-emerald-400/80" />
                  <span className="ml-2 text-xs font-mono text-[#64748B]">
                    aether.ai/chat · gemini-3-flash-preview
                  </span>
                </div>

                <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/10 text-xs">
                  {(
                    [
                      { id: "chat", label: "Thinking & Math" },
                      { id: "artifact", label: "React Artifact" },
                      { id: "mcp", label: "MCP Approval" },
                      { id: "python", label: "Python WASM" },
                    ] as Array<{ id: PreviewTab; label: string }>
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPreviewTab(t.id)}
                      className={`px-3 py-1 rounded-lg font-medium transition-all ${
                        previewTab === t.id
                          ? "bg-white dark:bg-midnight-800 shadow-sm text-aurora"
                          : "text-[#475569] dark:text-[#94A3B8] hover:text-aurora"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Preview Canvas */}
              <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[360px]">
                <div className="lg:col-span-5 p-6 border-b lg:border-b-0 lg:border-r border-black/10 dark:border-white/10 space-y-4">
                  <div className="ml-auto max-w-[90%] rounded-2xl px-4 py-3 bg-[#E6EEF9] dark:bg-[#172136] text-xs leading-relaxed">
                    {previewTab === "chat" &&
                      "Derive the closed-form solution for discounted cash flow and explain it concisely."}
                    {previewTab === "artifact" &&
                      "Build a responsive SaaS MRR dashboard artifact in React with Tailwind & Recharts."}
                    {previewTab === "mcp" &&
                      "Query my connected Supabase MCP database for this week's active signups."}
                    {previewTab === "python" &&
                      "Run a damped sine wave simulation in Python and plot the output curve."}
                  </div>

                  <div className="flex items-start gap-3">
                    <AetherMark size={20} spinning />
                    <div className="space-y-2.5 text-xs flex-1">
                      <div className="px-3 py-2 rounded-xl bg-aurora/10 border border-aurora/20 text-aurora font-mono text-[11px]">
                        Thought for 1.4s · 100% live-verified Gemini surface
                      </div>
                      <p className="text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                        {previewTab === "chat" &&
                          "Discounted Cash Flow sums future cash flows discounted by the required rate of return r across periods t = 1..n. KaTeX renders equations natively alongside syntax-highlighted code."}
                        {previewTab === "artifact" &&
                          "Compiled a live sandboxed React component with esm.sh import maps, live Edit mode, and versioned line-by-line Diff comparison."}
                        {previewTab === "mcp" &&
                          "Before running external MCP tools, Aether pauses and asks for your explicit approval — Allow once, Allow for this chat, or Deny."}
                        {previewTab === "python" &&
                          "Executed isolated Python 3 + NumPy + Matplotlib inside a Web Worker with your uploaded CSV files mounted at /data/."}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 p-6 bg-black/[0.02] dark:bg-black/25 flex flex-col justify-center">
                  {previewTab === "chat" && (
                    <div className="p-5 rounded-2xl glass-panel space-y-3 font-mono text-xs">
                      <div className="text-[10px] uppercase tracking-wider text-aurora">
                        KaTeX & Code Rendering
                      </div>
                      <div className="p-4 rounded-xl bg-white/80 dark:bg-midnight-900 text-center text-base font-display font-semibold">
                        DCF = Σ [ CFₜ / (1 + r)ᵗ ]
                      </div>
                      <pre className="p-3.5 rounded-xl bg-[#0D1321] text-[#E2E8F0] overflow-x-auto">
{`export const dcf = (flows: number[], r: number) =>
  flows.reduce((acc, cf, i) => acc + cf / (1 + r) ** (i + 1), 0);`}
                      </pre>
                    </div>
                  )}

                  {previewTab === "artifact" && (
                    <div className="p-5 rounded-2xl glass-panel space-y-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">MRR Dashboard Artifact · v2</span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 font-mono text-[10px]">
                          LIVE SANDBOX
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { k: "MRR", v: "₹4,82,000" },
                          { k: "Growth", v: "+28.4%" },
                          { k: "Active", v: "1,420" },
                        ].map((m) => (
                          <div
                            key={m.k}
                            className="p-3 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/5 dark:border-white/10"
                          >
                            <div className="text-[10px] text-[#64748B]">{m.k}</div>
                            <div className="font-display font-bold text-base mt-0.5">{m.v}</div>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-end gap-2 h-24 pt-2">
                        {[32, 45, 52, 64, 72, 86, 100].map((h, i) => (
                          <div
                            key={i}
                            style={{ height: `${h}%` }}
                            className="flex-1 rounded-t-lg bg-gradient-to-t from-[#4F46E5] to-[#06B6D4]"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {previewTab === "mcp" && (
                    <div className="p-5 rounded-2xl border border-aurora/40 bg-aurora/[0.06] space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold flex items-center gap-2">
                          <Plug className="w-4 h-4 text-aurora" /> execute_sql · Supabase MCP
                        </span>
                        <span className="text-[10px] font-semibold uppercase text-aurora">
                          Approval Required
                        </span>
                      </div>
                      <pre className="p-3 rounded-xl bg-black/10 dark:bg-black/35 text-[11px] font-mono overflow-x-auto">
{`{ "query": "SELECT count(*) FROM profiles WHERE created_at > now() - interval '7 days';" }`}
                      </pre>
                      <div className="flex flex-wrap gap-2">
                        <span className="px-3 py-1.5 rounded-lg bg-aurora text-white text-xs font-medium">
                          Allow once
                        </span>
                        <span className="px-3 py-1.5 rounded-lg border border-aurora text-aurora text-xs font-medium">
                          Allow for this chat
                        </span>
                        <span className="px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs">
                          Deny
                        </span>
                      </div>
                    </div>
                  )}

                  {previewTab === "python" && (
                    <div className="p-5 rounded-2xl bg-[#0D1321] text-[#E2E8F0] font-mono text-xs space-y-3">
                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                        <span>Pyodide WASM Worker · /data/sales.csv mounted</span>
                        <span className="text-emerald-400">Completed in 184ms</span>
                      </div>
                      <pre className="text-[#A5B4FC]">
{`>>> import numpy as np
>>> x = np.linspace(0, 10, 40)
>>> print(f"Peak amplitude: {np.sin(x).max():.4f}")
Peak amplitude: 0.9996`}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================ */}
        {/* CHAPTER 3: 3D TILT CAPABILITIES BENTO                        */}
        {/* ============================================================ */}
        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-24">
          <RevealOnScroll className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-aurora">
              Built for Builders
            </span>
            <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
              Six production engines in one glass interface.
            </h2>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: Brain,
                title: "Extended Thinking & Branching",
                desc: "Inspect chain-of-thought accordions, edit any past prompt to fork sibling branches (< 1 / 2 >), and switch responses effortlessly.",
              },
              {
                icon: Code2,
                title: "Live React, SVG & Mermaid Artifacts",
                desc: "Origin-isolated sandbox with esm.sh imports (Recharts, Lucide, Framer Motion), live in-panel code editing, and version diffing.",
              },
              {
                icon: Plug,
                title: "MCP Tool Calling with HITL",
                desc: "Connect remote Streamable HTTP or SSE MCP servers with AES-256-GCM encrypted tokens, SSRF guards, and inline approval cards.",
              },
              {
                icon: Database,
                title: "Projects & Supabase pgvector RAG",
                desc: "Upload PDFs, DOCX, Excel, and code into private Storage buckets with automatic 768-dim embeddings and instant vector retrieval.",
              },
              {
                icon: Mic,
                title: "Live Voice & Camera Vision",
                desc: "Native Gemini Live WebSocket PCM audio with instant barge-in interruption plus real-time camera frame streaming.",
              },
              {
                icon: Terminal,
                title: "Pyodide WASM Python Sandbox",
                desc: "Run Python 3, NumPy, Pandas, and Matplotlib charts safely in a Web Worker without waiting for remote containers.",
              },
            ].map((feat, idx) => (
              <RevealOnScroll key={feat.title} delayMs={idx * 70}>
                <TiltCard3D className="p-6 h-full">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#4F46E5]/20 to-[#06B6D4]/20 text-aurora flex items-center justify-center mb-4">
                    <feat.icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-semibold text-lg mb-2">{feat.title}</h3>
                  <p className="text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                    {feat.desc}
                  </p>
                </TiltCard3D>
              </RevealOnScroll>
            ))}
          </div>
        </section>

        {/* ============================================================ */}
        {/* CHAPTER 4: GEMINI ENGINE & LIVE PREFLIGHT LINEUP             */}
        {/* ============================================================ */}
        <section id="gemini" className="max-w-6xl mx-auto px-4 sm:px-6 py-24">
          <RevealOnScroll className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-aurora">
                <Cpu className="w-4 h-4" /> Pure Google Gemini Stack
              </span>
              <h2 className="font-display font-bold tracking-tight text-3xl sm:text-4xl">
                Verified before launch. Zero broken models.
              </h2>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                Aether automatically probes your key across both Google AI Studio and Vertex AI Express Mode before startup, surfacing only models that respond live with real-time latency telemetry.
              </p>
              <div className="space-y-2 pt-2 text-xs">
                {[
                  "Server-side API key proxy — secrets never touch browser memory",
                  "Real-time INR (₹) cost & token analytics dashboard",
                  "Native Google Search grounding with inline citations",
                ].map((pt) => (
                  <div key={pt} className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-aurora shrink-0" />
                    <span>{pt}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {MODEL_CATALOG.slice(0, 6).map((m) => (
                <TiltCard3D key={m.id} maxTilt={6} className="p-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-display font-semibold text-sm">{m.name}</span>
                    {m.badge && (
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-aurora/15 text-aurora font-semibold">
                        {m.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                    {m.description}
                  </p>
                  <div className="mt-3 pt-2 border-t border-black/5 dark:border-white/10 flex items-center justify-between text-[10px] font-mono text-[#64748B]">
                    <span>{(m.contextWindow / 1_000_000).toFixed(0)}M context</span>
                    <span>{m.supportsThinking ? "Thinking + Vision" : "Fast Vision"}</span>
                  </div>
                </TiltCard3D>
              ))}
            </div>
          </RevealOnScroll>
        </section>

        {/* ============================================================ */}
        {/* CHAPTER 5: RAZORPAY INR PRICING                              */}
        {/* ============================================================ */}
        <section id="pricing" className="max-w-6xl mx-auto px-4 sm:px-6 py-24">
          <RevealOnScroll className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-aurora">
              Simple INR Pricing via Razorpay
            </span>
            <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
              Start free. Scale on UPI or Card.
            </h2>
            <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
              Automatic 24-hour token resets plus rollover {TOKEN_PACK_1M.name} ({TOKEN_PACK_1M.priceLabel}) whenever you need extra headroom.
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {(["free", "pro", "ultra"] as PlanTier[]).map((tierKey, idx) => {
              const plan = BILLING_PLANS[tierKey];
              const featured = tierKey === "pro";
              return (
                <RevealOnScroll key={tierKey} delayMs={idx * 90}>
                  <TiltCard3D
                    maxTilt={7}
                    className={`p-6 h-full flex flex-col justify-between space-y-6 ${
                      featured ? "ring-2 ring-aurora/60" : ""
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display font-semibold text-2xl">{plan.name}</h3>
                        {featured && (
                          <span className="text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white font-semibold">
                            Most Popular
                          </span>
                        )}
                      </div>
                      <div className="font-display font-bold text-3xl">{plan.priceLabel}</div>
                      <ul className="space-y-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-start gap-2">
                            <Check className="w-4 h-4 text-aurora shrink-0 mt-0.5" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      href={signedInEmail ? "/chat" : "/signup"}
                      className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold transition-all ${
                        featured
                          ? "bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white hover:opacity-95 shadow-md"
                          : "border border-black/15 dark:border-white/15 hover:border-aurora"
                      }`}
                    >
                      {tierKey === "free" ? "Start Free" : `Choose ${plan.name}`}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </TiltCard3D>
                </RevealOnScroll>
              );
            })}
          </div>
        </section>

        {/* ============================================================ */}
        {/* CHAPTER 6: FINAL CTA & FOOTER                                */}
        {/* ============================================================ */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 pb-24">
          <RevealOnScroll>
            <div className="rounded-3xl glass-elevated p-8 sm:p-14 text-center space-y-6 shadow-2xl border border-aurora/25">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-[#4F46E5]/20 to-[#06B6D4]/20 mx-auto">
                <Zap className="w-7 h-7 text-aurora" />
              </div>
              <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
                Ready to step inside Aether?
              </h2>
              <p className="text-sm sm:text-base text-[#475569] dark:text-[#94A3B8] max-w-xl mx-auto">
                Sign in with Google in one click to sync your chats, Projects, RAG knowledge bases, and token budget across every device.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  href={signedInEmail ? "/chat" : "/login"}
                  className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-sm font-semibold shadow-lg transition-all"
                >
                  {signedInEmail ? "Launch Workspace" : "Continue to Sign In"}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/signup"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl border border-black/15 dark:border-white/15 hover:border-aurora text-sm font-semibold transition-all"
                >
                  Create Free Account
                </Link>
              </div>
            </div>
          </RevealOnScroll>

          <footer className="mt-14 pt-6 border-t border-black/10 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
            <div className="flex items-center gap-2">
              <AetherMark size={18} />
              <span>Aether AI · Powered by Google Gemini, Supabase & Razorpay</span>
            </div>
            <div className="flex items-center gap-5">
              <Link href="/login" className="hover:text-aurora">
                Sign In
              </Link>
              <Link href="/signup" className="hover:text-aurora">
                Sign Up
              </Link>
              <Link href="/chat" className="hover:text-aurora">
                Workspace
              </Link>
              <Link href="/analytics" className="hover:text-aurora">
                Analytics
              </Link>
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
}
