-- ============================================================================
-- Aether AI — Migration 002: MCP Tool Calling & Razorpay Subscription Billing
-- Fully idempotent migration (safe to re-run in Supabase SQL Editor)
-- ============================================================================

-- 1. Extend profiles with Razorpay Billing & Plan Tiers
alter table public.profiles
  add column if not exists plan_tier text default 'free' check (plan_tier in ('free', 'pro', 'ultra')),
  add column if not exists razorpay_customer_id text unique,
  add column if not exists razorpay_subscription_id text unique,
  add column if not exists subscription_status text default 'inactive',
  add column if not exists current_period_end timestamptz,
  add column if not exists cancel_at_period_end boolean default false,
  add column if not exists bonus_tokens integer default 0 check (bonus_tokens >= 0);

create index if not exists idx_profiles_razorpay_sub on public.profiles(razorpay_subscription_id);

-- 2. Razorpay Orders Table (Server-Owned Payment Verification & Double-Credit Protection)
create table if not exists public.razorpay_orders (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  razorpay_order_id text unique,
  razorpay_subscription_id text unique,
  razorpay_payment_id text,
  item text not null check (item in ('pro', 'ultra', 'topup_1m')),
  amount_paise integer not null,
  currency text not null default 'INR',
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_razorpay_orders_user on public.razorpay_orders(user_id, created_at desc);

-- 3. Razorpay Webhook Idempotency Table (prevents duplicate delivery processing via x-razorpay-event-id)
create table if not exists public.razorpay_webhook_events (
  event_id text primary key,
  event_type text not null,
  processed_at timestamptz default now()
);

-- 4. Token Usage Audit Ledger
create table if not exists public.token_usage_ledger (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  total_tokens integer generated always as (input_tokens + output_tokens) stored,
  created_at timestamptz default now()
);
create index if not exists idx_token_ledger_user_date on public.token_usage_ledger(user_id, created_at desc);

-- 5. Atomic Token Consumption RPC (consumes daily budget first, spills into bonus_tokens)
create or replace function public.consume_user_tokens(
  p_user_id uuid,
  p_tokens integer
)
returns table (
  tokens_used_today integer,
  daily_token_budget integer,
  bonus_tokens integer
)
language plpgsql
security definer set search_path = public
as $$
declare
  v_used integer;
  v_budget integer;
  v_bonus integer;
  v_reset timestamptz;
  v_overflow integer;
begin
  select p.tokens_used_today, p.daily_token_budget, p.bonus_tokens, p.tokens_reset_at
  into v_used, v_budget, v_bonus, v_reset
  from public.profiles p
  where p.id = p_user_id
  for update;

  if not found then
    return;
  end if;

  if v_reset is null or (now() - v_reset) > interval '24 hours' then
    v_used := 0;
    v_reset := now();
  end if;

  if v_used + p_tokens <= v_budget then
    v_used := v_used + p_tokens;
  else
    v_overflow := (v_used + p_tokens) - v_budget;
    v_used := v_budget;
    v_bonus := greatest(0, v_bonus - v_overflow);
  end if;

  update public.profiles
  set tokens_used_today = v_used,
      bonus_tokens = v_bonus,
      tokens_reset_at = v_reset,
      updated_at = now()
  where id = p_user_id;

  return query select v_used, v_budget, v_bonus;
end;
$$;

-- 6. Atomic Bonus Token Credit RPC (for Razorpay one-time token boost orders)
create or replace function public.credit_bonus_tokens(
  p_user_id uuid,
  p_tokens integer
)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  v_new_bonus integer;
begin
  update public.profiles
  set bonus_tokens = coalesce(bonus_tokens, 0) + greatest(0, p_tokens),
      updated_at = now()
  where id = p_user_id
  returning bonus_tokens into v_new_bonus;

  return coalesce(v_new_bonus, 0);
end;
$$;

-- 7. MCP (Model Context Protocol) Servers Registry
create table if not exists public.mcp_servers (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  url text not null,
  transport text not null default 'streamable-http' check (transport in ('streamable-http', 'sse')),
  auth_header_name text default 'Authorization',
  auth_token_encrypted text,
  is_enabled boolean default true,
  cached_tools jsonb default '[]'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_mcp_servers_user on public.mcp_servers(user_id);

-- 8. MCP Tool Invocation Logs
create table if not exists public.mcp_tool_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  server_id uuid references public.mcp_servers(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  tool_name text not null,
  status text not null check (status in ('completed', 'error')),
  duration_ms integer default 0,
  error_message text,
  created_at timestamptz default now()
);
create index if not exists idx_mcp_logs_user on public.mcp_tool_logs(user_id, created_at desc);

-- 9. Extend messages with persisted tool_calls metadata
alter table public.messages
  add column if not exists tool_calls jsonb default '[]'::jsonb;

-- 10. Strict Row-Level Security (Idempotent)
alter table public.razorpay_orders enable row level security;
alter table public.razorpay_webhook_events enable row level security;
alter table public.token_usage_ledger enable row level security;
alter table public.mcp_servers enable row level security;
alter table public.mcp_tool_logs enable row level security;

drop policy if exists "Users read own razorpay orders" on public.razorpay_orders;
create policy "Users read own razorpay orders" on public.razorpay_orders
  for select using (auth.uid() = user_id);

drop policy if exists "Users read own token ledger" on public.token_usage_ledger;
create policy "Users read own token ledger" on public.token_usage_ledger
  for select using (auth.uid() = user_id);

drop policy if exists "Users manage own mcp servers" on public.mcp_servers;
create policy "Users manage own mcp servers" on public.mcp_servers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users read own mcp tool logs" on public.mcp_tool_logs;
create policy "Users read own mcp tool logs" on public.mcp_tool_logs
  for select using (auth.uid() = user_id);

-- Allow authenticated users to insert/update their own orders, usage ledger & tool logs
drop policy if exists "Users insert own razorpay orders" on public.razorpay_orders;
create policy "Users insert own razorpay orders" on public.razorpay_orders
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own razorpay orders" on public.razorpay_orders;
create policy "Users update own razorpay orders" on public.razorpay_orders
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users insert own token ledger" on public.token_usage_ledger;
create policy "Users insert own token ledger" on public.token_usage_ledger
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users insert own mcp tool logs" on public.mcp_tool_logs;
create policy "Users insert own mcp tool logs" on public.mcp_tool_logs
  for insert with check (auth.uid() = user_id);
