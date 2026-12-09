import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { estimateCostInr, USD_TO_INR_RATE } from "@/lib/ai/models";
import { BILLING_PLANS } from "@/lib/razorpay/plans";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { AnalyticsSummary } from "@/types/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const empty: AnalyticsSummary = {
    currency: "INR",
    exchangeRateInr: USD_TO_INR_RATE,
    totalTokens14d: 0,
    estimatedCostInr14d: 0,
    tokensUsedToday: 0,
    dailyTokenBudget: BILLING_PLANS.free.dailyTokenBudget,
    bonusTokens: 0,
    dailySeries: [],
    byModel: [],
    mcpStats: { totalCalls: 0, successRate: 100, avgDurationMs: 0, recentLogs: [] },
  };

  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json(empty);

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json(empty);

  const rl = await checkRateLimit(user.id, "general");
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  const db = createAdminSupabase() ?? supabase;
  const sinceIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

  const [profileRes, ledgerRes, mcpRes] = await Promise.all([
    db
      .from("profiles")
      .select("tokens_used_today, daily_token_budget, bonus_tokens, tokens_reset_at")
      .eq("id", user.id)
      .single(),
    db
      .from("token_usage_ledger")
      .select("model, input_tokens, output_tokens, created_at")
      .eq("user_id", user.id)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: true }),
    db
      .from("mcp_tool_logs")
      .select("id, tool_name, status, duration_ms, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const dailyMap = new Map<string, { tokens: number; costInr: number }>();
  const modelMap = new Map<string, { inputTokens: number; outputTokens: number; costInr: number }>();
  let totalTokens14d = 0;
  let estimatedCostInr14d = 0;

  for (const row of ledgerRes.data ?? []) {
    const day = String(row.created_at).slice(0, 10);
    const inp = row.input_tokens ?? 0;
    const out = row.output_tokens ?? 0;
    const cost = estimateCostInr(row.model, inp, out);

    totalTokens14d += inp + out;
    estimatedCostInr14d += cost;

    const d = dailyMap.get(day) ?? { tokens: 0, costInr: 0 };
    d.tokens += inp + out;
    d.costInr += cost;
    dailyMap.set(day, d);

    const m = modelMap.get(row.model) ?? { inputTokens: 0, outputTokens: 0, costInr: 0 };
    m.inputTokens += inp;
    m.outputTokens += out;
    m.costInr += cost;
    modelMap.set(row.model, m);
  }

  const logs = mcpRes.data ?? [];
  const totalCalls = logs.length;
  const successes = logs.filter((l) => l.status === "completed").length;
  const avgDurationMs =
    totalCalls > 0
      ? Math.round(logs.reduce((acc, l) => acc + (l.duration_ms ?? 0), 0) / totalCalls)
      : 0;

  const prof = profileRes.data;
  const resetAt = prof?.tokens_reset_at ? new Date(prof.tokens_reset_at).getTime() : 0;
  const expired = Date.now() - resetAt > 24 * 60 * 60 * 1000;

  const summary: AnalyticsSummary = {
    currency: "INR",
    exchangeRateInr: USD_TO_INR_RATE,
    totalTokens14d,
    estimatedCostInr14d: Number(estimatedCostInr14d.toFixed(4)),
    tokensUsedToday: expired ? 0 : prof?.tokens_used_today ?? 0,
    dailyTokenBudget: prof?.daily_token_budget ?? BILLING_PLANS.free.dailyTokenBudget,
    bonusTokens: prof?.bonus_tokens ?? 0,
    dailySeries: Array.from(dailyMap.entries()).map(([date, val]) => ({
      date,
      tokens: val.tokens,
      costInr: Number(val.costInr.toFixed(4)),
    })),
    byModel: Array.from(modelMap.entries()).map(([model, val]) => ({
      model,
      inputTokens: val.inputTokens,
      outputTokens: val.outputTokens,
      costInr: Number(val.costInr.toFixed(4)),
    })),
    mcpStats: {
      totalCalls,
      successRate: totalCalls > 0 ? Math.round((successes / totalCalls) * 100) : 100,
      avgDurationMs,
      recentLogs: logs.slice(0, 15).map((l) => ({
        id: l.id,
        toolName: l.tool_name,
        status: l.status,
        durationMs: l.duration_ms ?? 0,
        createdAt: l.created_at,
      })),
    },
  };

  return NextResponse.json(summary);
}
