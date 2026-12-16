-- SnapCord M5 Additive Migration: screenshot_requests ledger + RLS
-- Target Supabase project: kixofatnvkympeijukpf
--
-- PRIVACY INVARIANT:
--   Screenshot image bytes are NEVER stored in PostgreSQL.
--   This table tracks request metadata and lifecycle state only.

create table if not exists public.screenshot_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  device_id uuid not null references public.devices (id) on delete cascade,
  discord_user_id text not null,
  guild_id text not null,
  channel_id text not null,
  status text not null default 'pending' check (status in ('pending', 'capturing', 'completed', 'failed', 'expired')),
  requested_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz,
  expires_at timestamptz not null,
  failure_reason text
);

create index if not exists idx_screenshot_requests_user_id
  on public.screenshot_requests (user_id, requested_at desc);

create index if not exists idx_screenshot_requests_device_id
  on public.screenshot_requests (device_id, requested_at desc);

-- Row Level Security: users can read only their own request history; writes are backend service-role only.
alter table public.screenshot_requests enable row level security;
alter table public.screenshot_requests force row level security;

drop policy if exists "screenshot_requests_select_own" on public.screenshot_requests;
create policy "screenshot_requests_select_own"
  on public.screenshot_requests
  for select
  to authenticated
  using (auth.uid() = user_id);
