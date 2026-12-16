-- SnapCord M2 Additive Migration: profiles table + Row Level Security (RLS)
-- Target Supabase project: kixofatnvkympeijukpf
--
-- IMPORTANT:
--   1. Inspect the remote Supabase database BEFORE pushing this migration.
--   2. If the project is shared with another application, rename `public.profiles`
--      to `public.snapcord_profiles` prior to applying.
--   3. Never run `supabase db reset` against the remote project.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  discord_user_id text not null unique,
  discord_username text not null,
  discord_avatar text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_discord_user_id
  on public.profiles (discord_user_id);

-- Keep updated_at current on profile updates
create or replace function public.snapcord_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_profiles_set_updated_at on public.profiles;
create trigger trg_profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.snapcord_set_updated_at();

-- Automatically sync verified Discord OAuth identity from auth.users into public.profiles
-- Uses immutable Discord User ID (`provider_id` / `sub` from Discord identity metadata).
create or replace function public.snapcord_handle_auth_user_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_discord_user_id text;
  v_discord_username text;
  v_discord_avatar text;
begin
  v_discord_user_id := coalesce(
    new.raw_user_meta_data ->> 'provider_id',
    new.raw_user_meta_data ->> 'sub'
  );

  -- Only create/update a SnapCord profile when a verified Discord snowflake ID is present
  if v_discord_user_id is null or length(trim(v_discord_user_id)) = 0 then
    return new;
  end if;

  v_discord_username := coalesce(
    nullif(new.raw_user_meta_data -> 'custom_claims' ->> 'global_name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'name', ''),
    'Discord User'
  );

  v_discord_avatar := nullif(new.raw_user_meta_data ->> 'avatar_url', '');

  insert into public.profiles (id, discord_user_id, discord_username, discord_avatar)
  values (new.id, v_discord_user_id, v_discord_username, v_discord_avatar)
  on conflict (id) do update
    set discord_user_id = excluded.discord_user_id,
        discord_username = excluded.discord_username,
        discord_avatar = excluded.discord_avatar,
        updated_at = timezone('utc', now());

  return new;
end;
$$;

drop trigger if exists trg_auth_users_snapcord_profile_insert on auth.users;
create trigger trg_auth_users_snapcord_profile_insert
  after insert on auth.users
  for each row
  execute function public.snapcord_handle_auth_user_sync();

drop trigger if exists trg_auth_users_snapcord_profile_update on auth.users;
create trigger trg_auth_users_snapcord_profile_update
  after update of raw_user_meta_data on auth.users
  for each row
  execute function public.snapcord_handle_auth_user_sync();

-- Row Level Security: zero cross-account read or write access
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);
