"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Box,
  Brain,
  Check,
  Database,
  Globe,
  Mic,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { BILLING_PLANS, TOKEN_PACK_1M } from "@/lib/razorpay/plans";
import { MODEL_CATALOG } from "@/lib/ai/models";
import { AetherMark } from "@/components/ui/AetherMark";
import { Aether3DScene } from "@/components/landing/Aether3DScene";
import { TiltCard3D } from "@/components/landing/TiltCard3D";
import { RevealOnScroll } from "@/components/landing/RevealOnScroll";
import { Model3DViewer } from "@/components/three/Model3DViewer";
import { PlanTier } from "@/types/chat";

type PreviewTab = "3d" | "knowledge" | "documents" | "voice";

const CHAPTERS = [
  { id: "hero", label: "Overview" },
  { id: "workspace", label: "3D & Knowledge" },
  { id: "features", label: "Capabilities" },
  { id: "models", label: "AI Models" },
  { id: "pricing", label: "Pricing (₹)" },
];

export function LandingPage() {
  const [dark, setDark] = useState(true);
  const [scrollPct, setScrollPct] = useState(0);
  const [activeChapter, setActiveChapter] = useState("hero");
  const [previewTab, setPreviewTab] = useState<PreviewTab>("3d");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("aether-theme");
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

  const showcaseTiltDeg = previewTab === "3d" ? 0 : Math.max(0, 12 - scrollPct * 48);

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#F4F7FB] dark:bg-[#090D16] text-[#0F172A] dark:text-[#F1F5F9] aurora-backdrop selection:bg-aurora/30">
      {/* Live GPU Three.js Ambient 3D Background */}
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
              3D Studio
            </a>
            <a href="#features" className="hover:text-aurora transition-colors">
              Capabilities
            </a>
            <a href="#models" className="hover:text-aurora transition-colors">
              AI Models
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
        {/* CHAPTER 1: HERO SECTION */}
        <section
          id="hero"
          className="min-h-[90vh] max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-20 flex flex-col items-center justify-center text-center"
        >
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full glass-elevated text-xs font-medium mb-7 animate-float-slow">
            <Sparkles className="w-3.5 h-3.5 text-aurora" />
            <span>Universal Knowledge AI · Live Web Search · Interactive 3D Studio</span>
          </div>

          <h1 className="font-display font-bold tracking-tight text-4xl sm:text-6xl lg:text-7xl max-w-4xl leading-[1.06]">
            Every answer you seek,{" "}
            <span className="bg-gradient-to-r from-[#4F46E5] via-[#06B6D4] to-[#818CF8] bg-clip-text text-transparent animate-aurora-text">
              sculpted in 3D.
            </span>
          </h1>

          <p className="mt-6 text-sm sm:text-lg text-[#475569] dark:text-[#94A3B8] max-w-2xl leading-relaxed">
            A calm, minimalist knowledge companion built for real-world learning, research, live news, document insights, and interactive 3D model exploration — powered by live-verified AI models.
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

          {/* Floating Stat Pills */}
          <div className="mt-14 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl w-full">
            {[
              { value: "Live", label: "Real-Time Web Search" },
              { value: "3D", label: "GLB / OBJ / STL Viewer" },
              { value: "250K", label: "Free Daily Tokens" },
              { value: "Voice", label: "Live Audio & Vision" },
            ].map((stat) => (
              <div key={stat.label} className="p-3.5 rounded-2xl glass-panel text-center">
                <div className="font-display font-bold text-xl sm:text-2xl text-aurora">
                  {stat.value}
                </div>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          <a
            href="#workspace"
            aria-label="Scroll to explore"
            className="mt-12 flex flex-col items-center gap-2 text-[11px] uppercase tracking-widest text-[#64748B] hover:text-aurora transition-colors"
          >
            <span>Explore interactive 3D</span>
            <span className="w-5 h-8 rounded-full border border-current flex justify-center pt-1.5">
              <span className="w-1 h-2 rounded-full bg-current animate-scroll-wheel" />
            </span>
          </a>
        </section>

        {/* CHAPTER 2: FLEXIBLE INTERACTIVE 3D STUDIO & KNOWLEDGE SHOWCASE */}
        <section id="workspace" className="max-w-6xl mx-auto px-4 sm:px-6 py-20">
          <RevealOnScroll className="text-center max-w-2xl mx-auto mb-10 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-aurora">
              Interactive 3D &amp; Knowledge
            </span>
            <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
              Learn visually. Explore in 3D.
            </h2>
            <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
              Rotate, zoom, switch lighting, or drop your own <code className="font-mono text-aurora">.glb</code>, <code className="font-mono text-aurora">.obj</code>, or <code className="font-mono text-aurora">.stl</code> 3D models right here — or switch tabs to preview real-time research and document learning.
            </p>
          </RevealOnScroll>

          <div className="perspective-1200">
            <div
              style={{
                transform: `rotateX(${showcaseTiltDeg.toFixed(2)}deg)`,
                transition: "transform 200ms ease-out",
              }}
              className="rounded-3xl glass-elevated shadow-[0_30px_90px_rgba(15,23,42,0.24)] overflow-hidden border border-black/10 dark:border-white/15"
            >
              {/* Window Bar + Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03]">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-400/80" />
                  <span className="w-3 h-3 rounded-full bg-amber-400/80" />
                  <span className="w-3 h-3 rounded-full bg-emerald-400/80" />
                  <span className="ml-2 text-xs font-mono text-[#64748B]">
                    aether.ai · interactive-studio
                  </span>
                </div>

                <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/10 text-xs">
                  {(
                    [
                      { id: "3d", label: "3D Model Studio" },
                      { id: "knowledge", label: "Live Search Q&A" },
                      { id: "documents", label: "Document Study" },
                      { id: "voice", label: "Voice & Vision" },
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

              {/* Showcase Body */}
              {previewTab === "3d" ? (
                <div className="p-5 sm:p-6">
                  <Model3DViewer
                    initialPreset="solar"
                    heightClass="h-[340px] sm:h-[410px]"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[360px]">
                  <div className="lg:col-span-5 p-6 border-b lg:border-b-0 lg:border-r border-black/10 dark:border-white/10 space-y-4">
                    <div className="ml-auto max-w-[90%] rounded-2xl px-4 py-3 bg-[#E6EEF9] dark:bg-[#172136] text-xs leading-relaxed">
                      {previewTab === "knowledge" &&
                        "Explain the latest breakthroughs in solid-state batteries and how they compare to lithium-ion."}
                      {previewTab === "documents" &&
                        "Summarize key findings and risks from my uploaded 40-page annual research report."}
                      {previewTab === "voice" &&
                        "Hold up a diagram or ask a question out loud — get a calm spoken explanation in real time."}
                    </div>

                    <div className="flex items-start gap-3">
                      <AetherMark size={20} spinning />
                      <div className="space-y-2.5 text-xs flex-1">
                        <div className="px-3 py-2 rounded-xl bg-aurora/10 border border-aurora/20 text-aurora font-mono text-[11px]">
                          Live Web Grounding · Verified Sources
                        </div>
                        <p className="text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                          {previewTab === "knowledge" &&
                            "Aether verifies current facts online before answering, giving you clear plain-language breakdowns with clickable source links — never outdated guesses."}
                          {previewTab === "documents" &&
                            "Upload PDFs, Word documents, or spreadsheets into a Project knowledge base. Aether indexes them with pgvector for instant cited answers."}
                          {previewTab === "voice" &&
                            "Natural two-way voice conversations with instant interruption support and live camera awareness for study diagrams, books, and objects."}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-7 p-6 bg-black/[0.02] dark:bg-black/25 flex flex-col justify-center">
                    {previewTab === "knowledge" && (
                      <div className="p-5 rounded-2xl glass-panel space-y-3 text-xs">
                        <div className="text-[10px] uppercase tracking-wider text-aurora font-semibold">
                          Structured Knowledge Summary
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3 rounded-xl bg-white/80 dark:bg-midnight-900">
                            <div className="font-semibold">Energy Density</div>
                            <p className="text-[#475569] dark:text-[#94A3B8] mt-1">
                              Up to 400–500 Wh/kg vs ~250 Wh/kg in standard lithium-ion cells.
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-white/80 dark:bg-midnight-900">
                            <div className="font-semibold">Safety &amp; Charging</div>
                            <p className="text-[#475569] dark:text-[#94A3B8] mt-1">
                              Non-flammable solid electrolyte with faster 10–80% charge cycles.
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <span className="px-2.5 py-1 rounded-full bg-aurora/10 text-aurora text-[11px]">
                            [1] Nature Energy · Verified
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-aurora/10 text-aurora text-[11px]">
                            [2] IEA Battery Outlook · Verified
                          </span>
                        </div>
                      </div>
                    )}

                    {previewTab === "documents" && (
                      <div className="p-5 rounded-2xl glass-panel space-y-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">Climate_Policy_Report_2026.pdf</span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-semibold">
                            INDEXED · 42 CHUNKS
                          </span>
                        </div>
                        <ul className="space-y-2 text-[#475569] dark:text-[#CBD5E1] list-disc pl-4">
                          <li>Solar + storage reached cost parity across 84% of surveyed grids.</li>
                          <li>Grid transmission bottlenecks remain the primary deployment risk.</li>
                          <li>Includes automatic citations pointing straight to matched sections.</li>
                        </ul>
                      </div>
                    )}

                    {previewTab === "voice" && (
                      <div className="p-6 rounded-2xl glass-panel text-center space-y-3">
                        <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#4F46E5] to-[#06B6D4] text-white flex items-center justify-center shadow-lg">
                          <Mic className="w-6 h-6" />
                        </div>
                        <div className="font-display font-semibold text-base">
                          Live Voice &amp; Camera Learning
                        </div>
                        <p className="text-xs text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                          Ask questions hands-free while studying or share your camera view to explore textbooks, charts, and physical objects together.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* CHAPTER 3: CAPABILITIES */}
        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-20">
          <RevealOnScroll className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-aurora">
              Designed for Clarity
            </span>
            <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
              Built for curiosity, not clutter.
            </h2>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: Globe,
                title: "Real-Time Web Grounding",
                desc: "Every answer checks live sources automatically for current leaders, breaking news, prices, and recent discoveries.",
              },
              {
                icon: Box,
                title: "Flexible 3D Model Studio",
                desc: "Explore built-in 3D science models or drag-and-drop your own .GLB, .GLTF, .OBJ, or .STL files, then snap a view to ask AI.",
              },
              {
                icon: BookOpen,
                title: "Pure Knowledge Assistant",
                desc: "Focused on clear explanations, history, science, business, and everyday learning — free from unwanted code clutter.",
              },
              {
                icon: Database,
                title: "Document Knowledge Bases",
                desc: "Upload PDFs, Word files, and spreadsheets to build personal research folders with instant semantic recall.",
              },
              {
                icon: Brain,
                title: "Step-by-Step Reasoning",
                desc: "Toggle Extended Thinking whenever you want to see how complex questions are broken down clearly.",
              },
              {
                icon: ShieldCheck,
                title: "Private & Synced",
                desc: "Google Sign-In, Brevo Email OTP security, Incognito mode, and clean one-click export or account control.",
              },
            ].map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <RevealOnScroll key={feat.title} delayMs={idx * 60}>
                  <TiltCard3D maxTilt={6} className="p-6 h-full space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#4F46E5]/15 to-[#06B6D4]/20 text-aurora flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-display font-semibold text-base">{feat.title}</h3>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                      {feat.desc}
                    </p>
                  </TiltCard3D>
                </RevealOnScroll>
              );
            })}
          </div>
        </section>

        {/* CHAPTER 4: VERIFIED MULTI-PROVIDER MODELS */}
        <section id="models" className="max-w-6xl mx-auto px-4 sm:px-6 py-20">
          <RevealOnScroll className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="text-xs font-semibold uppercase tracking-widest text-aurora">
                Live-Verified AI Engines
              </span>
              <h2 className="font-display font-bold tracking-tight text-3xl sm:text-4xl">
                Only working models, tested live.
              </h2>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                Aether automatically tests configured providers (Google Gemini, Cohere, NVIDIA NIM, OpenRouter, xKiro, and Agnes AI) and surfaces only responsive models in your workspace.
              </p>
              <div className="pt-2">
                <Link
                  href="/chat"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-semibold transition-all"
                >
                  Start Asking Now <ArrowRight className="w-3.5 h-3.5" />
                </Link>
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
                    <span>
                      {m.contextWindow >= 1_000_000
                        ? `${(m.contextWindow / 1_000_000).toFixed(0)}M context`
                        : `${Math.round(m.contextWindow / 1000)}K context`}
                    </span>
                    <span>{m.supportsThinking ? "Thinking + Search" : "Fast Search"}</span>
                  </div>
                </TiltCard3D>
              ))}
            </div>
          </RevealOnScroll>
        </section>

        {/* CHAPTER 5: RAZORPAY INR PRICING */}
        <section id="pricing" className="max-w-6xl mx-auto px-4 sm:px-6 py-20">
          <RevealOnScroll className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-aurora">
              Simple INR Pricing via Razorpay
            </span>
            <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
              Start free. Upgrade anytime.
            </h2>
            <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
              Automatic 24-hour token resets plus rollover {TOKEN_PACK_1M.name} ({TOKEN_PACK_1M.priceLabel}) via UPI or Card.
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {(["free", "pro", "ultra"] as PlanTier[]).map((tierKey, idx) => {
              const plan = BILLING_PLANS[tierKey];
              const featured = tierKey === "pro";
              return (
                <RevealOnScroll key={tierKey} delayMs={idx * 80}>
                  <TiltCard3D
                    maxTilt={6}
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

        {/* CHAPTER 6: FINAL CTA & FOOTER */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-20">
          <RevealOnScroll>
            <div className="rounded-3xl glass-elevated p-8 sm:p-14 text-center space-y-6 shadow-2xl border border-aurora/25">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-[#4F46E5]/20 to-[#06B6D4]/20 mx-auto">
                <Zap className="w-7 h-7 text-aurora" />
              </div>
              <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl">
                Ready to explore with Aether?
              </h2>
              <p className="text-sm sm:text-base text-[#475569] dark:text-[#94A3B8] max-w-xl mx-auto">
                Sign in with Google or Email OTP to sync your chats, study documents, preferences, and 3D explorations across devices.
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
              <span>Aether AI · Universal Knowledge &amp; Interactive 3D Workspace</span>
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
