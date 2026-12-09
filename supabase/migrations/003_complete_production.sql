-- ============================================================================
-- Aether AI — Migration 003: Full-Text Search, Public Share Snapshots & Realtime
-- Fully idempotent migration (safe to re-run in Supabase SQL Editor)
-- ============================================================================

-- 1. Full-Text Search generated tsvector columns + GIN indexes
alter table public.conversations
  add column if not exists search_tsv tsvector
  generated always as (to_tsvector('english', coalesce(title, ''))) stored;

alter table public.messages
  add column if not exists search_tsv tsvector
  generated always as (to_tsvector('english', coalesce(content, ''))) stored;

create index if not exists idx_conversations_search_tsv on public.conversations using gin(search_tsv);
create index if not exists idx_messages_search_tsv on public.messages using gin(search_tsv);

-- 2. Public Read-Only Shareable Conversation Snapshots
create table if not exists public.shared_conversations (
  id uuid primary key default uuid_generate_v4(),
  slug text unique not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  title text not null,
  model text not null default 'gemini-2.5-flash',
  messages jsonb not null default '[]'::jsonb,
  is_public boolean not null default true,
  created_at timestamptz default now()
);
create index if not exists idx_shared_conversations_slug on public.shared_conversations(slug);
create index if not exists idx_shared_conversations_user on public.shared_conversations(user_id);

alter table public.shared_conversations enable row level security;

drop policy if exists "Anyone can read public shared chats" on public.shared_conversations;
create policy "Anyone can read public shared chats" on public.shared_conversations
  for select using (is_public = true or auth.uid() = user_id);

drop policy if exists "Users manage own shared chats" on public.shared_conversations;
create policy "Users manage own shared chats" on public.shared_conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3. Enable Supabase Realtime on conversations & messages (safe idempotent DO block)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.conversations;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.messages;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
