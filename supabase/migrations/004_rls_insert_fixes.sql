-- ============================================================================
-- Aether AI — Migration 004: RLS Insert Fixes for Razorpay Orders & Analytics
-- Run this if you already applied migrations 001–003
-- ============================================================================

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
