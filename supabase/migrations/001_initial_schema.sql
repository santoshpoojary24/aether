-- ============================================================================
-- Aether AI — Full Production Supabase Schema
-- Includes: Auth Profiles, Projects, Branching Message Trees, pgvector RAG,
-- Private Storage Bucket, Token Usage Tracking, and Strict Row-Level Security
-- ============================================================================

create extension if not exists "uuid-ossp";
create extension if not exists "vector";

-- 1. User Profiles (Memory, Writing Style, Daily Token Budget)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  custom_memory text default '',
  writing_style text default 'normal',
  custom_style_prompt text default '',
  daily_token_budget integer default 250000,
  tokens_used_today integer default 0,
  tokens_reset_at timestamptz default now(),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Auto-create profile on Supabase Auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Projects (Shared Knowledge Bases & Custom Instructions)
create table if not exists public.projects (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text default '',
  system_instructions text default '',
  color text default '#4F46E5',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_projects_user on public.projects(user_id);

-- 3. Conversations
create table if not exists public.conversations (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null default 'New Chat',
  model text not null default 'gemini-2.5-flash',
  is_pinned boolean default false,
  is_archived boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_conversations_user_updated on public.conversations(user_id, updated_at desc);
create index if not exists idx_conversations_project on public.conversations(project_id);

-- 4. Tree-Structured Messages (Supports Editing, Forking & Branching)
create table if not exists public.messages (
  id uuid primary key default uuid_generate_v4(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.messages(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null default '',
  thinking_content text,
  thinking_duration_ms integer,
  model text,
  attachments jsonb default '[]'::jsonb,
  citations jsonb default '[]'::jsonb,
  artifacts jsonb default '[]'::jsonb,
  token_count integer default 0,
  created_at timestamptz default now()
);
create index if not exists idx_messages_conversation on public.messages(conversation_id, created_at asc);
create index if not exists idx_messages_parent on public.messages(parent_id);

-- 5. Uploaded Documents (Private Storage Metadata)
create table if not exists public.documents (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  storage_path text not null,
  chunk_count integer default 0,
  created_at timestamptz default now()
);
create index if not exists idx_documents_user on public.documents(user_id);
create index if not exists idx_documents_project on public.documents(project_id);

-- 6. Document Chunks with pgvector (768 dims for Gemini text-embedding-004)
create table if not exists public.document_chunks (
  id uuid primary key default uuid_generate_v4(),
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  metadata jsonb default '{}'::jsonb,
  embedding vector(768) not null,
  created_at timestamptz default now()
);
create index if not exists idx_chunks_embedding_hnsw
  on public.document_chunks using hnsw (embedding vector_cosine_ops);
create index if not exists idx_chunks_scope
  on public.document_chunks(user_id, project_id, conversation_id);

-- 7. Semantic Vector Search RPC (Enforces auth.uid() isolation)
create or replace function public.match_document_chunks(
  query_embedding vector(768),
  match_threshold float default 0.55,
  match_count int default 6,
  filter_project_id uuid default null,
  filter_conversation_id uuid default null
)
returns table (
  id uuid,
  document_id uuid,
  file_name text,
  content text,
  similarity float
)
language sql
stable
as $$
  select
    dc.id,
    dc.document_id,
    d.file_name,
    dc.content,
    1 - (dc.embedding <=> query_embedding) as similarity
  from public.document_chunks dc
  join public.documents d on d.id = dc.document_id
  where dc.user_id = auth.uid()
    and (
      (filter_project_id is not null and dc.project_id = filter_project_id)
      or (filter_conversation_id is not null and dc.conversation_id = filter_conversation_id)
    )
    and 1 - (dc.embedding <=> query_embedding) >= match_threshold
  order by dc.embedding <=> query_embedding
  limit match_count;
$$;

-- 8. Enable Strict Row-Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;

drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Users manage own projects" on public.projects;
create policy "Users manage own projects" on public.projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own conversations" on public.conversations;
create policy "Users manage own conversations" on public.conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own messages" on public.messages;
create policy "Users manage own messages" on public.messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own documents" on public.documents;
create policy "Users manage own documents" on public.documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own chunks" on public.document_chunks;
create policy "Users manage own chunks" on public.document_chunks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 9. Private Storage Bucket for Attachments
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do nothing;

drop policy if exists "Users upload own attachments" on storage.objects;
create policy "Users upload own attachments" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users read own attachments" on storage.objects;
create policy "Users read own attachments" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own attachments" on storage.objects;
create policy "Users delete own attachments" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
