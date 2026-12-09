-- ============================================================================
-- Aether AI — Migration 005: Brevo Email OTP Codes & Cooldown Tracking
-- Strictly server-side (RLS enabled with no public policies — service role only)
-- ============================================================================

create table if not exists public.email_otp_codes (
  id uuid primary key default uuid_generate_v4(),
  email text not null,
  purpose text not null check (purpose in ('signin', 'signup', 'reset_password')),
  code_hash text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  consumed_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_otp_lookup
  on public.email_otp_codes(email, purpose, created_at desc);

create index if not exists idx_email_otp_expires
  on public.email_otp_codes(expires_at);

alter table public.email_otp_codes enable row level security;
