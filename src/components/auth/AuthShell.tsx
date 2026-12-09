"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
  User,
  ShieldCheck,
  Plug,
  Database,
  LogOut,
} from "lucide-react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { AetherMark } from "@/components/ui/AetherMark";

export type AuthMode = "signin" | "signup" | "otp" | "forgot";

function GoogleLogo() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function GitHubLogo() {
  return (
    <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}

function getPasswordStrength(password: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!password) return { score: 0, label: "", color: "bg-slate-300" };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  if (score <= 1) return { score: 1, label: "Weak", color: "bg-red-500" };
  if (score === 2) return { score: 2, label: "Fair", color: "bg-amber-500" };
  if (score === 3) return { score: 3, label: "Good", color: "bg-cyan-500" };
  return { score: 4, label: "Strong", color: "bg-emerald-500" };
}

function AuthShellInner({ defaultMode }: { defaultMode: AuthMode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get("error");
  const nextPath = searchParams.get("next") || "/chat";

  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [dark, setDark] = useState(false);

  // Form fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<"google" | "github" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(urlError);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [signedInUser, setSignedInUser] = useState<{
    email: string;
    fullName: string;
    avatarUrl: string | null;
  } | null>(null);

  const configured = isSupabaseConfigured();
  const strength = useMemo(() => getPasswordStrength(password), [password]);

  useEffect(() => {
    const saved = localStorage.getItem("aether-theme");
    const isDark =
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);

    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
        setSignedInUser({
          email: data.user.email || "",
          fullName:
            (typeof meta.full_name === "string" && meta.full_name) ||
            (typeof meta.name === "string" && meta.name) ||
            data.user.email?.split("@")[0] ||
            "User",
          avatarUrl:
            (typeof meta.avatar_url === "string" && meta.avatar_url) ||
            (typeof meta.picture === "string" && meta.picture) ||
            null,
        });
      }
    });
  }, []);

  // 30-second live OTP resend countdown timer
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setOtpSent(false);
    setOtpCode("");
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("aether-theme", next ? "dark" : "light");
  };

  const handleOAuth = async (provider: "google" | "github") => {
    const supabase = createClient();
    if (!supabase) {
      setErrorMsg("Supabase environment variables are not configured in .env.local.");
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setOauthLoading(provider);

    try {
      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/chat";
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          ...(provider === "google"
            ? {
                queryParams: {
                  access_type: "offline",
                  prompt: "select_account",
                },
              }
            : {}),
        },
      });
      if (error) {
        setErrorMsg(error.message);
        setOauthLoading(null);
      }
    } catch (err) {
      setErrorMsg((err as Error)?.message || `Failed to start ${provider} sign-in.`);
      setOauthLoading(null);
    }
  };

  const requestBrevoOtp = async (
    purpose: "signin" | "signup" | "reset_password",
    isResend = false
  ): Promise<boolean> => {
    if (cooldownSec > 0) {
      setErrorMsg(`Please wait ${cooldownSec}s before requesting another OTP.`);
      return false;
    }
    if (!email.trim()) {
      setErrorMsg("Please enter your email address first.");
      return false;
    }

    if (isResend) setResending(true);
    else setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          purpose,
          fullName: fullName.trim() || undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (typeof data.retryAfterSec === "number" && data.retryAfterSec > 0) {
          setCooldownSec(data.retryAfterSec);
        }
        setErrorMsg(data.error || "Could not send verification OTP.");
        return false;
      }

      setOtpSent(true);
      setCooldownSec(typeof data.cooldownSec === "number" ? data.cooldownSec : 30);
      setSuccessMsg(
        data.message || `6-digit code sent via Brevo to ${email.trim()}.`
      );
      return true;
    } catch {
      setErrorMsg("Network error while sending OTP email.");
      return false;
    } finally {
      setLoading(false);
      setResending(false);
    }
  };

  const verifyBrevoOtp = async (purpose: "signin" | "signup" | "reset_password") => {
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMsg("Please enter the 6-digit verification code from your email.");
      return;
    }
    if (purpose === "signup" || purpose === "reset_password") {
      if (password.length < 8) {
        setErrorMsg("Password must be at least 8 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Passwords do not match.");
        return;
      }
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          purpose,
          code: otpCode.trim(),
          fullName: fullName.trim() || undefined,
          password: purpose === "signin" ? undefined : password,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || "OTP verification failed.");
        return;
      }

      setSuccessMsg(data.message || "Verified!");
      if (data.signedIn) {
        router.push(nextPath.startsWith("/") ? nextPath : "/chat");
        router.refresh();
      } else {
        switchMode("signin");
        setSuccessMsg(data.message || "Success! You can now sign in.");
      }
    } catch {
      setErrorMsg("Network error while verifying OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    if (!supabase) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    // 1. Standard Email + Password Sign In
    if (mode === "signin") {
      setLoading(true);
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
        } else {
          router.push(nextPath.startsWith("/") ? nextPath : "/chat");
          router.refresh();
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    // 2. Sign Up with Brevo Email OTP (Step 1: validate & send OTP -> Step 2: verify OTP & create account)
    if (mode === "signup") {
      if (!otpSent) {
        if (password.length < 8) {
          setErrorMsg("Password must be at least 8 characters long.");
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg("Passwords do not match.");
          return;
        }
        await requestBrevoOtp("signup");
      } else {
        await verifyBrevoOtp("signup");
      }
      return;
    }

    // 3. Passwordless Sign In via Brevo Email OTP
    if (mode === "otp") {
      if (!otpSent) {
        await requestBrevoOtp("signin");
      } else {
        await verifyBrevoOtp("signin");
      }
      return;
    }

    // 4. Inline Forgot Password via Brevo Email OTP (directly on Sign In page)
    if (mode === "forgot") {
      if (!otpSent) {
        await requestBrevoOtp("reset_password");
      } else {
        await verifyBrevoOtp("reset_password");
      }
    }
  };

  const handleSignOutCurrent = async () => {
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    setSignedInUser(null);
  };

  const currentOtpPurpose: "signin" | "signup" | "reset_password" =
    mode === "signup" ? "signup" : mode === "forgot" ? "reset_password" : "signin";

  return (
    <div className="min-h-screen w-full bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Feature Showcase Panel (Desktop) */}
        <section className="hidden lg:flex lg:col-span-6 flex-col justify-between p-9 rounded-3xl glass-panel relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-gradient-to-br from-[#4F46E5]/25 to-[#06B6D4]/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-gradient-to-tr from-[#06B6D4]/20 to-[#4F46E5]/15 blur-3xl pointer-events-none" />

          <div className="relative space-y-6">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <AetherMark size={30} />
              <span className="font-display font-semibold tracking-tight text-xl">Aether AI</span>
            </Link>

            <div className="space-y-3 pt-4">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-aurora/10 text-aurora text-xs font-medium">
                <Sparkles className="w-3.5 h-3.5" /> Powered by Google Gemini & Brevo OTP
              </div>
              <h1 className="font-display font-semibold tracking-tight text-4xl leading-tight">
                Your unified AI workspace, synced everywhere.
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                Sign in with Google, password, or instant 6-digit Brevo Email OTP to sync chats, Projects, pgvector knowledge bases, MCP tools, and Razorpay token budgets.
              </p>
            </div>

            <div className="space-y-3.5 pt-3">
              {[
                {
                  icon: ShieldCheck,
                  title: "Brevo Email OTP & Google Auth",
                  desc: "HMAC-hashed 6-digit OTPs with 30-second cooldown rate limiting and Supabase RLS.",
                },
                {
                  icon: Database,
                  title: "Private Projects & pgvector RAG",
                  desc: "Upload PDFs, DOCX, and spreadsheets into searchable knowledge bases.",
                },
                {
                  icon: Plug,
                  title: "MCP Tool Calling & Interactive Artifacts",
                  desc: "Connect remote MCP servers with HITL safety and live React/Python sandboxes.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/55 dark:bg-white/[0.04] border border-black/5 dark:border-white/10"
                >
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4F46E5]/15 to-[#06B6D4]/15 text-aurora flex items-center justify-center shrink-0">
                    <item.icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{item.title}</div>
                    <div className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                      {item.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative pt-6 text-xs text-[#64748B] flex items-center justify-between border-t border-black/5 dark:border-white/10">
            <span>Encrypted sessions · 30s OTP rate protection</span>
            <Link href="/chat" className="text-aurora hover:underline font-medium">
              Try Guest Mode →
            </Link>
          </div>
        </section>

        {/* Right Glassmorphic Auth Form Card */}
        <section className="lg:col-span-6 rounded-3xl glass-elevated p-6 sm:p-8 shadow-2xl flex flex-col justify-between space-y-6">
          <div className="flex items-center justify-between">
            {mode === "forgot" ? (
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:text-aurora transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
              </button>
            ) : (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:text-aurora transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Home
              </Link>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              title="Toggle light/dark mode"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="space-y-5 my-auto">
            <div className="flex flex-col items-center lg:items-start text-center lg:text-left space-y-1.5">
              <div className="lg:hidden mb-1">
                <AetherMark size={34} />
              </div>
              <h2 className="font-display font-semibold tracking-tight text-2xl sm:text-3xl">
                {mode === "signup"
                  ? "Create your account"
                  : mode === "otp"
                  ? "Sign in with Email OTP"
                  : mode === "forgot"
                  ? "Reset password via Email OTP"
                  : "Welcome back"}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                {mode === "signup"
                  ? otpSent
                    ? "Enter the 6-digit verification code sent to your email."
                    : "Start with 250,000 free Gemini tokens per day. Verified via Brevo OTP."
                  : mode === "otp"
                  ? otpSent
                    ? "Enter the 6-digit sign-in code sent to your inbox."
                    : "We'll send a 6-digit one-time passcode via Brevo."
                  : mode === "forgot"
                  ? otpSent
                    ? "Enter the 6-digit OTP from your email and choose a new password."
                    : "Enter your account email to receive a 6-digit reset OTP via Brevo."
                  : "Sign in to continue your conversations and Projects."}
              </p>
            </div>

            {!configured ? (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-2">
                <p className="font-semibold">Supabase Auth is not configured yet.</p>
                <p>
                  Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>.env.local</code>, then restart the server.
                </p>
                <Link href="/chat" className="inline-flex items-center gap-1 underline text-aurora font-medium">
                  Continue in Guest Mode <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : signedInUser ? (
              <div className="p-5 rounded-2xl border border-black/10 dark:border-white/10 space-y-4">
                <div className="flex items-center gap-3">
                  {signedInUser.avatarUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={signedInUser.avatarUrl}
                      alt={signedInUser.fullName}
                      className="w-11 h-11 rounded-full object-cover border border-black/10 dark:border-white/15"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#4F46E5] to-[#06B6D4] text-white font-semibold flex items-center justify-center">
                      {signedInUser.fullName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{signedInUser.fullName}</div>
                    <div className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                      {signedInUser.email}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <Link
                    href="/chat"
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white text-sm font-medium hover:opacity-95 transition-opacity"
                  >
                    Open Workspace <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOutCurrent}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-sm font-medium"
                  >
                    <LogOut className="w-4 h-4" /> Switch Account
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Mode Tabs (Hidden when inside Forgot Password OTP subflow) */}
                {mode !== "forgot" && (
                  <div className="grid grid-cols-3 p-1 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06] text-xs font-medium">
                    {(
                      [
                        { id: "signin", label: "Sign In" },
                        { id: "signup", label: "Sign Up" },
                        { id: "otp", label: "Email OTP" },
                      ] as Array<{ id: AuthMode; label: string }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => switchMode(tab.id)}
                        className={`py-2 rounded-xl transition-all ${
                          mode === tab.id
                            ? "bg-white dark:bg-midnight-800 shadow-sm text-[#0F172A] dark:text-white font-semibold"
                            : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Primary Google OAuth + GitHub OAuth (shown on Sign In & Sign Up) */}
                {(mode === "signin" || mode === "signup") && !otpSent && (
                  <>
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        disabled={oauthLoading !== null || loading}
                        onClick={() => handleOAuth("google")}
                        className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-white dark:bg-midnight-900 border border-black/15 dark:border-white/15 hover:border-aurora shadow-sm text-sm font-medium transition-all disabled:opacity-60"
                      >
                        {oauthLoading === "google" ? (
                          <Loader2 className="w-4 h-4 animate-spin text-aurora" />
                        ) : (
                          <GoogleLogo />
                        )}
                        <span>
                          {oauthLoading === "google"
                            ? "Redirecting to Google..."
                            : "Continue with Google"}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={oauthLoading !== null || loading}
                        onClick={() => handleOAuth("github")}
                        className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/10 dark:border-white/10 hover:border-aurora text-sm font-medium transition-all disabled:opacity-60"
                      >
                        {oauthLoading === "github" ? (
                          <Loader2 className="w-4 h-4 animate-spin text-aurora" />
                        ) : (
                          <GitHubLogo />
                        )}
                        <span>
                          {oauthLoading === "github"
                            ? "Redirecting to GitHub..."
                            : "Continue with GitHub"}
                        </span>
                      </button>
                    </div>

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-black/10 dark:border-white/10" />
                      <span className="px-3 text-[11px] uppercase tracking-wider text-[#64748B]">
                        or with email
                      </span>
                      <div className="flex-grow border-t border-black/10 dark:border-white/10" />
                    </div>
                  </>
                )}

                {/* Alerts */}
                {errorMsg && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-300 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>{errorMsg}</p>
                  </div>
                )}

                {successMsg && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>{successMsg}</p>
                  </div>
                )}

                {/* Unified Form */}
                <form onSubmit={handleSubmit} className="space-y-3">
                  {/* Full Name (Sign Up step 1) */}
                  {mode === "signup" && !otpSent && (
                    <div className="relative">
                      <User className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora transition-colors"
                      />
                    </div>
                  )}

                  {/* Email Address */}
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      disabled={otpSent}
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      className="w-full pl-10 pr-20 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora transition-colors disabled:opacity-70"
                    />
                    {otpSent && (
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setOtpCode("");
                          setErrorMsg(null);
                          setSuccessMsg(null);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-aurora hover:underline"
                      >
                        Change
                      </button>
                    )}
                  </div>

                  {/* 6-Digit Brevo Email OTP Input + 30-Second Cooldown Resend */}
                  {otpSent && mode !== "signin" && (
                    <div className="space-y-2">
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-aurora absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          required
                          autoFocus
                          value={otpCode}
                          onChange={(e) =>
                            setOtpCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))
                          }
                          placeholder="Enter 6-digit OTP"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white/90 dark:bg-midnight-900 border border-aurora/50 text-center font-mono text-base tracking-[0.45em] outline-none focus:border-aurora"
                        />
                      </div>

                      <div className="flex items-center justify-between px-1 text-xs">
                        <span className="text-[#64748B]">Didn&apos;t receive the code?</span>
                        <button
                          type="button"
                          disabled={cooldownSec > 0 || resending}
                          onClick={() => requestBrevoOtp(currentOtpPurpose, true)}
                          className="inline-flex items-center gap-1 font-medium text-aurora hover:underline disabled:opacity-50 disabled:no-underline"
                        >
                          {resending ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" /> Sending...
                            </>
                          ) : cooldownSec > 0 ? (
                            <>
                              <Clock className="w-3 h-3" /> Resend in {cooldownSec}s
                            </>
                          ) : (
                            "Resend OTP"
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Password Input (Sign In, Sign Up Step 1, or Forgot Password Step 2) */}
                  {(mode === "signin" ||
                    (mode === "signup" && !otpSent) ||
                    (mode === "forgot" && otpSent)) && (
                    <div className="space-y-2">
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={mode === "signin" ? 1 : 8}
                          autoComplete={mode === "signin" ? "current-password" : "new-password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            mode === "forgot"
                              ? "New password (min 8 characters)"
                              : mode === "signup"
                              ? "Password (min 8 characters)"
                              : "Password"
                          }
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-aurora"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {(mode === "signup" || mode === "forgot") && password.length > 0 && (
                        <div className="space-y-1 px-1">
                          <div className="grid grid-cols-4 gap-1.5">
                            {[1, 2, 3, 4].map((bar) => (
                              <div
                                key={bar}
                                className={`h-1 rounded-full transition-all ${
                                  strength.score >= bar
                                    ? strength.color
                                    : "bg-black/10 dark:bg-white/10"
                                }`}
                              />
                            ))}
                          </div>
                          <div className="text-[11px] text-[#64748B] flex justify-between">
                            <span>Password strength</span>
                            <span className="font-medium">{strength.label}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Confirm Password (Sign Up Step 1 or Forgot Password Step 2) */}
                  {((mode === "signup" && !otpSent) || (mode === "forgot" && otpSent)) && (
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={
                          mode === "forgot" ? "Confirm new password" : "Confirm password"
                        }
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora transition-colors"
                      />
                    </div>
                  )}

                  {/* Inline Forgot Password (Email OTP) trigger on Sign In page */}
                  {mode === "signin" && (
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => switchMode("otp")}
                        className="text-[#475569] dark:text-[#94A3B8] hover:text-aurora"
                      >
                        Use Email OTP instead
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode("forgot")}
                        className="text-aurora hover:underline font-medium"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}

                  {/* Cooldown Notice before Step 1 resend if user just requested an OTP */}
                  {!otpSent && mode !== "signin" && cooldownSec > 0 && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 px-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Please wait {cooldownSec}s before requesting the next OTP.</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      loading ||
                      oauthLoading !== null ||
                      (!otpSent && mode !== "signin" && cooldownSec > 0)
                    }
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-sm font-medium shadow-sm transition-all disabled:opacity-50"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {loading
                        ? "Please wait..."
                        : mode === "signin"
                        ? "Sign In"
                        : mode === "signup"
                        ? otpSent
                          ? "Verify OTP & Create Account"
                          : cooldownSec > 0
                          ? `Wait ${cooldownSec}s to Send OTP`
                          : "Send Verification OTP"
                        : mode === "otp"
                        ? otpSent
                          ? "Verify OTP & Sign In"
                          : cooldownSec > 0
                          ? `Wait ${cooldownSec}s to Send OTP`
                          : "Send Sign-In OTP"
                        : otpSent
                        ? "Verify OTP & Reset Password"
                        : cooldownSec > 0
                        ? `Wait ${cooldownSec}s to Send OTP`
                        : "Send Reset OTP"}
                    </span>
                  </button>
                </form>
              </>
            )}
          </div>

          <div className="pt-3 border-t border-black/5 dark:border-white/10 flex items-center justify-between text-xs text-[#64748B]">
            <span>
              {mode === "signup" ? (
                <>
                  Already have an account?{" "}
                  <Link href="/login" className="text-aurora font-medium hover:underline">
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  New to Aether?{" "}
                  <Link href="/signup" className="text-aurora font-medium hover:underline">
                    Create account
                  </Link>
                </>
              )}
            </span>
            <Link href="/chat" className="hover:text-aurora transition-colors">
              Continue as guest →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

export function AuthShell({ defaultMode }: { defaultMode: AuthMode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] dark:bg-[#090D16]">
          <AetherMark size={36} spinning />
        </div>
      }
    >
      <AuthShellInner defaultMode={defaultMode} />
    </Suspense>
  );
}
