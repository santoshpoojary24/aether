"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Download,
  KeyRound,
  LogIn,
  LogOut,
  Save,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
  Zap,
} from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { createClient } from "@/lib/supabase/client";
import { BILLING_PLANS } from "@/lib/razorpay/plans";
import { AetherMark } from "@/components/ui/AetherMark";
import { BillingModal } from "@/components/billing/BillingModal";
import { PlanTier } from "@/types/chat";

const MEMORY_QUICK_CHIPS = [
  "Explain topics in simple, everyday language",
  "Use short bullet points and clear headings",
  "Include real-world examples when teaching",
  "I am a student preparing for exams",
  "Include Indian context and INR when relevant",
];

export function ProfilePageClient() {
  const router = useRouter();
  const store = useChatStore();

  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [memoryDraft, setMemoryDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [showPhotoInput, setShowPhotoInput] = useState(false);
  const [showDangerZone, setShowDangerZone] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem("aether-theme");
    if (savedTheme === "dark") document.documentElement.classList.add("dark");

    let cleanup = () => {};
    store.hydrateFromSupabase().then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setDisplayName(store.userFullName || "");
    setAvatarUrl(store.userAvatarUrl || "");
    setMemoryDraft(store.customMemory || "");
  }, [store.userFullName, store.userAvatarUrl, store.customMemory]);

  const currentTier: PlanTier = store.billingStatus?.planTier ?? "free";
  const used = store.billingStatus?.tokensUsedToday ?? 0;
  const budget = store.billingStatus?.dailyTokenBudget ?? BILLING_PLANS.free.dailyTokenBudget;
  const bonus = store.billingStatus?.bonusTokens ?? 0;
  const remaining = Math.max(0, budget - used);
  const usagePct = Math.min(100, Math.round((used / Math.max(budget, 1)) * 100));

  const appendMemoryChip = (chip: string) => {
    setMemoryDraft((prev) => {
      const clean = prev.trim();
      if (clean.toLowerCase().includes(chip.toLowerCase())) return prev;
      return clean ? `${clean}. ${chip}.` : `${chip}.`;
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedToast(null);

    try {
      store.setUserFullName(displayName.trim());
      store.setCustomMemory(memoryDraft);

      const supabase = createClient();
      if (supabase && store.userEmail) {
        const res = await fetch("/api/account", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: displayName.trim() || store.userEmail.split("@")[0],
            avatarUrl: avatarUrl.trim(),
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Could not update profile.");
        }

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          await supabase
            .from("profiles")
            .update({
              custom_memory: memoryDraft,
              updated_at: new Date().toISOString(),
            })
            .eq("id", user.id);
        }
      }

      setSavedToast("Changes saved");
      setTimeout(() => setSavedToast(null), 2600);
    } catch (err) {
      setErrorMsg((err as Error)?.message || "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await store.signOut();
    router.push("/login");
  };

  const handleDeleteAccount = async () => {
    if (
      !window.confirm(
        "Permanently delete your Aether account, all chats, projects, and uploaded files? This cannot be undone."
      )
    ) {
      return;
    }
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/account", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Could not delete account.");
      } else {
        await store.signOut();
        router.push("/login");
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop px-4 py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Minimalist Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-1">
          <div className="flex items-center gap-3">
            <AetherMark size={28} />
            <div>
              <h1 className="font-display font-semibold tracking-tight text-2xl">
                Your Profile
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Personal info, learning preferences, and plan balance.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium transition-colors"
            >
              <Settings className="w-3.5 h-3.5" /> Settings
            </Link>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white text-xs font-medium shadow-sm hover:opacity-95 transition-opacity"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Chat
            </Link>
          </div>
        </header>

        {!store.userEmail ? (
          <div className="p-8 sm:p-10 rounded-3xl glass-elevated text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-aurora/10 text-aurora flex items-center justify-center">
              <User className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display font-semibold text-xl">You&apos;re browsing as a Guest</h2>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                Sign in with Google or Email OTP to sync your chats, save your personal preferences, and track your usage across devices.
              </p>
            </div>
            <div className="pt-1">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white text-sm font-medium shadow-sm hover:opacity-95 transition-opacity"
              >
                <LogIn className="w-4 h-4" /> Sign In / Create Account
              </Link>
            </div>
          </div>
        ) : (
          <>
            {savedToast && (
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4" /> {savedToast}
              </div>
            )}
            {errorMsg && (
              <div className="px-4 py-2.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-300 text-xs">
                {errorMsg}
              </div>
            )}

            {/* 1. Simple Identity + Personalization Card */}
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    {avatarUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={avatarUrl}
                        alt={displayName || store.userEmail}
                        className="w-16 h-16 rounded-2xl object-cover border border-black/10 dark:border-white/15 shrink-0 shadow-sm"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#4F46E5] to-[#06B6D4] text-white text-2xl font-display font-semibold flex items-center justify-center shrink-0 shadow-sm">
                        {(displayName || store.userEmail).slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-lg font-display font-semibold truncate">
                        {displayName || store.userEmail.split("@")[0]}
                      </div>
                      <div className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                        {store.userEmail}
                      </div>
                      <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-aurora/15 text-aurora font-semibold">
                        {BILLING_PLANS[currentTier].name} Plan
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPhotoInput((v) => !v)}
                    className="px-3 py-1.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium transition-colors"
                  >
                    {showPhotoInput ? "Hide Photo URL" : "Change Photo"}
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                      Your Name
                    </label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="What should Aether call you?"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora transition-colors"
                    />
                  </div>

                  {showPhotoInput && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                        Profile Photo Link (HTTPS)
                      </label>
                      <input
                        type="url"
                        value={avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        placeholder="https://example.com/photo.jpg"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora transition-colors"
                      />
                    </div>
                  )}
                </div>
              </section>

              {/* 2. Simple "About You" AI Memory Card with 1-Click Chips */}
              <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-3.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-aurora" />
                  <h2 className="font-display font-semibold text-base">
                    How should Aether explain things to you?
                  </h2>
                </div>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  Tap a quick preference below or write a short note so every answer feels tailored to you.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {MEMORY_QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => appendMemoryChip(chip)}
                      className="px-2.5 py-1 rounded-full text-[11px] border border-black/10 dark:border-white/10 hover:border-aurora hover:text-aurora bg-black/[0.02] dark:bg-white/[0.03] transition-colors"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <textarea
                  value={memoryDraft}
                  onChange={(e) => setMemoryDraft(e.target.value)}
                  rows={3}
                  placeholder="Example: Keep explanations clear and easy to follow with everyday examples."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora transition-colors"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-xs sm:text-sm font-medium shadow-sm disabled:opacity-50 transition-opacity"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? "Saving..." : "Save Profile"}
                  </button>
                </div>
              </section>
            </form>

            {/* 3. Simple Plan & Usage Summary */}
            <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-aurora" />
                  <h2 className="font-display font-semibold text-base">Plan &amp; Daily Usage</h2>
                </div>
                <span className="text-xs font-semibold text-aurora">
                  {BILLING_PLANS[currentTier].name} · {BILLING_PLANS[currentTier].priceLabel}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#475569] dark:text-[#94A3B8]">
                    {remaining.toLocaleString("en-IN")} daily tokens remaining
                  </span>
                  <span className="font-mono font-medium">{usagePct}% used</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${usagePct}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] transition-all"
                  />
                </div>
                {bonus > 0 && (
                  <div className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    Extra bonus reserve:{" "}
                    <strong className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                      {bonus.toLocaleString("en-IN")} tokens
                    </strong>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setBillingOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium transition-colors"
                >
                  <CreditCard className="w-3.5 h-3.5" /> Upgrade / Add Tokens
                </button>
                <Link
                  href="/analytics"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium transition-colors"
                >
                  <BarChart3 className="w-3.5 h-3.5" /> View Activity &amp; Cost (₹)
                </Link>
              </div>
            </section>

            {/* 4. Clean Account Actions + Collapsible Danger Zone */}
            <section className="p-5 sm:p-6 rounded-3xl glass-elevated space-y-4">
              <h2 className="font-display font-semibold text-base">Account &amp; Security</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Link
                  href="/forgot-password"
                  className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 text-aurora" /> Change Password
                </Link>
                <a
                  href="/api/account?export=true"
                  className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-aurora" /> Export My Data
                </a>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5 text-aurora" /> Sign Out
                </button>
              </div>

              <div className="pt-2 border-t border-black/5 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => setShowDangerZone((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] hover:text-red-500 transition-colors"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Danger Zone</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showDangerZone ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showDangerZone && (
                  <div className="mt-3 p-3.5 rounded-2xl bg-red-500/5 border border-red-500/20 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      Permanently erase your account, chat history, and uploaded files.
                    </p>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDeleteAccount}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium disabled:opacity-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deleting ? "Deleting..." : "Delete Account"}
                    </button>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>

      <BillingModal open={billingOpen} onClose={() => setBillingOpen(false)} />
    </div>
  );
}
