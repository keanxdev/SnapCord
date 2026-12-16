-- SnapCord M3 Additive Migration: devices + device_pairing_codes + RLS
-- Target Supabase project: kixofatnvkympeijukpf
--
-- Rules:
--   - Additive only (non-destructive).
--   - Never store raw device tokens or raw pairing codes — only SHA-256 hashes.
--   - Never expose device_token_hash or device_pairing_codes to client roles.

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  device_name text not null,
  device_token_hash text not null unique,
  client_version text,
  status text not null default 'offline' check (status in ('online', 'offline', 'revoked')),
  remote_screenshots_enabled boolean not null default false,
  has_saved_region boolean not null default false,
  last_heartbeat_at timestamptz,
  last_connected_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_devices_user_id
  on public.devices (user_id);

create index if not exists idx_devices_status
  on public.devices (status);

drop trigger if exists trg_devices_set_updated_at on public.devices;
create trigger trg_devices_set_updated_at
  before update on public.devices
  for each row
  execute function public.snapcord_set_updated_at();

create table if not exists public.device_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_device_pairing_codes_user_id
  on public.device_pairing_codes (user_id);

create index if not exists idx_device_pairing_codes_expires_at
  on public.device_pairing_codes (expires_at);

-- Row Level Security
alter table public.devices enable row level security;
alter table public.devices force row level security;

-- Authenticated users may read only their own device rows; writes happen via apps/server service role.
drop policy if exists "devices_select_own" on public.devices;
create policy "devices_select_own"
  on public.devices
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Revoke direct column select on device_token_hash for anon/authenticated roles.
revoke select (device_token_hash) on public.devices from anon, authenticated;

-- Pairing codes are strictly backend-only (no anon/authenticated policies).
alter table public.device_pairing_codes enable row level security;
alter table public.device_pairing_codes force row level security;
