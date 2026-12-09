"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3, Cpu, IndianRupee, Wrench, Zap, RefreshCw } from "lucide-react";
import { AnalyticsSummary } from "@/types/chat";
import { formatInr } from "@/lib/ai/models";
import { AetherMark } from "@/components/ui/AetherMark";

export function AnalyticsDashboard() {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = () => {
    setLoading(true);
    fetch("/api/analytics")
      .then((r) => r.json())
      .then((d: AnalyticsSummary) => setData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const saved = localStorage.getItem("aether-theme");
    if (saved === "dark") document.documentElement.classList.add("dark");
    loadAnalytics();
  }, []);

  const maxDailyTokens = Math.max(
    1,
    ...(data?.dailySeries.map((d) => d.tokens) ?? [1])
  );

  const todayPct = data
    ? Math.min(100, Math.round((data.tokensUsedToday / Math.max(1, data.dailyTokenBudget)) * 100))
    : 0;

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#090D16] aurora-backdrop px-4 py-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AetherMark size={26} />
            <div>
              <h1 className="font-display font-semibold tracking-tight text-2xl sm:text-3xl">
                Usage & Cost Analytics
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                14-day Gemini token usage, estimated cost in Indian Rupees (₹), and MCP tool activity.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAnalytics}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-panel hover:border-aurora text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Chat
            </Link>
          </div>
        </header>

        {loading || !data ? (
          <div className="p-12 text-center text-sm text-[#475569]">Loading analytics...</div>
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-3xl glass-elevated space-y-1">
                <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                  <Cpu className="w-4 h-4 text-aurora" /> 14-Day Tokens
                </div>
                <div className="text-2xl font-display font-semibold tracking-tight">
                  {data.totalTokens14d.toLocaleString("en-IN")}
                </div>
              </div>

              <div className="p-5 rounded-3xl glass-elevated space-y-1">
                <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                  <IndianRupee className="w-4 h-4 text-aurora" /> Estimated Cost (INR)
                </div>
                <div className="text-2xl font-display font-semibold tracking-tight">
                  {formatInr(data.estimatedCostInr14d)}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Rate: ₹{data.exchangeRateInr} / USD
                </div>
              </div>

              <div className="p-5 rounded-3xl glass-elevated space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                  <Zap className="w-4 h-4 text-aurora" /> Today&apos;s Budget
                </div>
                <div className="text-lg font-display font-semibold tracking-tight">
                  {data.tokensUsedToday.toLocaleString("en-IN")} / {data.dailyTokenBudget.toLocaleString("en-IN")}
                </div>
                <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${todayPct}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#06B6D4]"
                  />
                </div>
                {data.bonusTokens > 0 && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    +{data.bonusTokens.toLocaleString("en-IN")} bonus reserve
                  </div>
                )}
              </div>

              <div className="p-5 rounded-3xl glass-elevated space-y-1">
                <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                  <Wrench className="w-4 h-4 text-aurora" /> MCP Tool Health
                </div>
                <div className="text-2xl font-display font-semibold tracking-tight">
                  {data.mcpStats.totalCalls} calls
                </div>
                <div className="text-[11px] text-[#64748B]">
                  {data.mcpStats.successRate}% ok · {data.mcpStats.avgDurationMs}ms avg
                </div>
              </div>
            </div>

            {/* 14-Day Daily Token & Cost Bar Chart */}
            <div className="p-6 rounded-3xl glass-elevated space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-medium text-sm">
                  <BarChart3 className="w-4 h-4 text-aurora" /> Daily Token Burn & Cost (₹)
                </div>
                <span className="text-xs text-[#64748B]">Hover bars for exact ₹ cost</span>
              </div>
              {data.dailySeries.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] py-8 text-center">
                  No usage recorded yet. Sign in and send a message in Chat to see live token counts and ₹ costs here.
                </p>
              ) : (
                <div className="flex items-end gap-2 h-44 pt-4">
                  {data.dailySeries.map((day) => {
                    const pct = Math.max(8, Math.round((day.tokens / maxDailyTokens) * 100));
                    return (
                      <div
                        key={day.date}
                        className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                      >
                        <span className="text-[10px] font-mono text-[#64748B]">
                          {formatInr(day.costInr)}
                        </span>
                        <div
                          title={`${day.date}: ${day.tokens.toLocaleString("en-IN")} tokens (${formatInr(day.costInr)})`}
                          style={{ height: `${pct}%` }}
                          className="w-full max-w-[38px] rounded-t-xl bg-gradient-to-t from-[#4F46E5] to-[#06B6D4] opacity-85 hover:opacity-100 transition-all"
                        />
                        <span className="text-[10px] font-mono text-[#475569] dark:text-[#94A3B8]">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Breakdown by Model & Recent MCP Logs */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-5 rounded-3xl glass-elevated space-y-3">
                <h2 className="font-display font-semibold tracking-tight text-xl">
                  Usage & Cost by Model
                </h2>
                {data.byModel.length === 0 ? (
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    No model usage recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.byModel.map((m) => (
                      <div
                        key={m.model}
                        className="flex items-center justify-between text-xs px-3.5 py-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]"
                      >
                        <div>
                          <div className="font-mono font-medium">{m.model}</div>
                          <div className="text-[10px] text-[#64748B]">
                            In: {m.inputTokens.toLocaleString("en-IN")} · Out: {m.outputTokens.toLocaleString("en-IN")}
                          </div>
                        </div>
                        <span className="font-mono font-semibold text-aurora">
                          {formatInr(m.costInr)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-5 rounded-3xl glass-elevated space-y-3">
                <h2 className="font-display font-semibold tracking-tight text-xl">
                  Recent MCP Tool Calls
                </h2>
                {data.mcpStats.recentLogs.length === 0 ? (
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    No MCP tool invocations logged yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.mcpStats.recentLogs.map((l) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between text-xs px-3.5 py-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]"
                      >
                        <span className="font-mono">{l.toolName}</span>
                        <span
                          className={
                            l.status === "completed"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-red-500"
                          }
                        >
                          {l.status} · {l.durationMs}ms
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
