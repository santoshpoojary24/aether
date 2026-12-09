"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Download,
  KeyRound,
  LogIn,
  LogOut,
  Save,
  Settings,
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
  const usagePct = Math.min(100, Math.round((used / Math.max(budget, 1)) * 100));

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

        const { data: { user } } = await supabase.auth.getUser();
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

      setSavedToast("Profile saved!");
      setTimeout(() => setSavedToast(null), 2500);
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
        "Permanently delete your Aether account, all chats, projects, and uploaded files?"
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
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop px-4 py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Clean Top Navigation */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AetherMark size={28} />
            <div>
              <h1 className="font-display font-semibold tracking-tight text-2xl sm:text-3xl">
                Your Profile
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Manage your identity, personal AI memory, plan balance, and privacy.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium"
            >
              <Settings className="w-3.5 h-3.5" /> Settings
            </Link>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Chat
            </Link>
          </div>
        </header>

        {!store.userEmail ? (
          <div className="p-8 rounded-3xl glass-elevated text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-aurora/10 text-aurora flex items-center justify-center">
              <User className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display font-semibold text-xl">You&apos;re in Guest Mode</h2>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                Sign in with Google or email to unlock your synced profile, Razorpay plans, personal AI memory, and usage analytics.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-1">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white text-sm font-medium"
              >
                <LogIn className="w-4 h-4" /> Sign In / Sign Up
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Feedback Alerts */}
            {savedToast && (
              <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4" /> {savedToast}
              </div>
            )}
            {errorMsg && (
              <div className="px-4 py-3 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-300 text-xs">
                {errorMsg}
              </div>
            )}

            {/* 1. Identity & Personal Memory Form */}
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <section className="p-6 rounded-3xl glass-elevated space-y-5">
                <div className="flex items-center gap-4">
                  {avatarUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={avatarUrl}
                      alt={displayName || store.userEmail}
                      className="w-16 h-16 rounded-2xl object-cover border border-black/10 dark:border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#4F46E5] to-[#06B6D4] text-white text-2xl font-display font-semibold flex items-center justify-center shrink-0">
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
                    <span className="inline-block mt-1.5 text-[10px] uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-aurora/15 text-aurora font-semibold">
                      {BILLING_PLANS[currentTier].name} Member
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                      Display Name
                    </label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                      Profile Photo URL (optional)
                    </label>
                    <input
                      type="url"
                      value={avatarUrl}
                      onChange={(e) => setAvatarUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
                    />
                  </div>
                </div>
              </section>

              {/* 2. Personal AI Memory */}
              <section className="p-6 rounded-3xl glass-elevated space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-aurora" />
                  <h2 className="font-display font-semibold text-lg">Personal AI Memory</h2>
                </div>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  Share helpful context about yourself (your role, preferred language, or tools) so Aether personalizes every reply automatically.
                </p>
                <textarea
                  value={memoryDraft}
                  onChange={(e) => setMemoryDraft(e.target.value)}
                  rows={3}
                  placeholder="Example: I am a software developer working with Next.js, Python, and Supabase. Keep explanations concise with practical examples."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-sm font-medium disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? "Saving..." : "Save Profile"}
                  </button>
                </div>
              </section>
            </form>

            {/* 3. Plan & Token Balance */}
            <section className="p-6 rounded-3xl glass-elevated space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-aurora" />
                  <h2 className="font-display font-semibold text-lg">Plan & Token Balance</h2>
                </div>
                <span className="text-xs font-semibold text-aurora">
                  {BILLING_PLANS[currentTier].name} ({BILLING_PLANS[currentTier].priceLabel})
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono">
                  <span>
                    Used today: {used.toLocaleString("en-IN")} / {budget.toLocaleString("en-IN")} tokens
                  </span>
                  <span>{usagePct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${usagePct}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] transition-all"
                  />
                </div>
                <div className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  Bonus token reserve:{" "}
                  <strong className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                    {bonus.toLocaleString("en-IN")}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setBillingOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium"
                >
                  <CreditCard className="w-3.5 h-3.5" /> Manage Plan / Buy Tokens (₹)
                </button>
                <Link
                  href="/analytics"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium"
                >
                  <BarChart3 className="w-3.5 h-3.5" /> View Usage & Cost (₹)
                </Link>
              </div>
            </section>

            {/* 4. Account & Privacy */}
            <section className="p-6 rounded-3xl glass-elevated space-y-4">
              <h2 className="font-display font-semibold text-lg">Account & Privacy</h2>
              <div className="flex flex-wrap gap-2.5">
                <a
                  href="/api/account?export=true"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" /> Download My Data (JSON)
                </a>
                <Link
                  href="/forgot-password"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Reset Password
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteAccount}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleting ? "Deleting..." : "Delete Account"}
                </button>
              </div>
            </section>
          </>
        )}
      </div>

      <BillingModal open={billingOpen} onClose={() => setBillingOpen(false)} />
    </div>
  );
}
