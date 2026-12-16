-- SnapCord M4 Additive Migration: discord_guilds + discord_channels + RLS
-- Target Supabase project: kixofatnvkympeijukpf

create table if not exists public.discord_guilds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  guild_id text not null,
  guild_name text,
  authorized boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, guild_id)
);

create index if not exists idx_discord_guilds_user_id
  on public.discord_guilds (user_id);

create index if not exists idx_discord_guilds_guild_id
  on public.discord_guilds (guild_id);

create table if not exists public.discord_channels (
  id uuid primary key default gen_random_uuid(),
  guild_id uuid not null references public.discord_guilds (id) on delete cascade,
  channel_id text not null,
  authorized boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  unique (guild_id, channel_id)
);

create index if not exists idx_discord_channels_guild_id
  on public.discord_channels (guild_id);

create index if not exists idx_discord_channels_channel_id
  on public.discord_channels (channel_id);

-- Row Level Security: zero cross-account access
alter table public.discord_guilds enable row level security;
alter table public.discord_guilds force row level security;

drop policy if exists "discord_guilds_select_own" on public.discord_guilds;
create policy "discord_guilds_select_own"
  on public.discord_guilds
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "discord_guilds_insert_own" on public.discord_guilds;
create policy "discord_guilds_insert_own"
  on public.discord_guilds
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "discord_guilds_update_own" on public.discord_guilds;
create policy "discord_guilds_update_own"
  on public.discord_guilds
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "discord_guilds_delete_own" on public.discord_guilds;
create policy "discord_guilds_delete_own"
  on public.discord_guilds
  for delete
  to authenticated
  using (auth.uid() = user_id);

alter table public.discord_channels enable row level security;
alter table public.discord_channels force row level security;

drop policy if exists "discord_channels_select_own" on public.discord_channels;
create policy "discord_channels_select_own"
  on public.discord_channels
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.discord_guilds g
      where g.id = discord_channels.guild_id
        and g.user_id = auth.uid()
    )
  );

drop policy if exists "discord_channels_insert_own" on public.discord_channels;
create policy "discord_channels_insert_own"
  on public.discord_channels
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.discord_guilds g
      where g.id = discord_channels.guild_id
        and g.user_id = auth.uid()
    )
  );

drop policy if exists "discord_channels_update_own" on public.discord_channels;
create policy "discord_channels_update_own"
  on public.discord_channels
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.discord_guilds g
      where g.id = discord_channels.guild_id
        and g.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.discord_guilds g
      where g.id = discord_channels.guild_id
        and g.user_id = auth.uid()
    )
  );

drop policy if exists "discord_channels_delete_own" on public.discord_channels;
create policy "discord_channels_delete_own"
  on public.discord_channels
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.discord_guilds g
      where g.id = discord_channels.guild_id
        and g.user_id = auth.uid()
    )
  );
