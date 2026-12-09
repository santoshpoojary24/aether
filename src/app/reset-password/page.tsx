"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Eye, EyeOff, AlertCircle, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AetherMark } from "@/components/ui/AetherMark";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setErrorMsg("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    const supabase = createClient();
    if (!supabase) return;
    setLoading(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) setErrorMsg(error.message);
    else {
      router.push("/chat");
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop">
      <div className="w-full max-w-md rounded-3xl glass-elevated p-8 shadow-2xl space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <AetherMark size={34} />
          <h1 className="font-display font-semibold tracking-tight text-2xl">
            Choose a new password
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Enter a strong password of at least 8 characters.
          </p>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {errorMsg}
          </div>
        )}

        <form onSubmit={handleUpdate} className="space-y-3">
          <div className="relative">
            <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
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
          <div className="relative">
            <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Confirm new password"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-sm font-medium disabled:opacity-50"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {loading ? "Updating..." : "Update Password"}
          </button>
        </form>
      </div>
    </div>
  );
}
