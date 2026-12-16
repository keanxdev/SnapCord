-- SnapCord Additive Migration: explicit role table grants for PostgREST (authenticated + service_role)
-- Target Supabase project: kixofatnvkympeijukpf
--
-- Note: RLS policies remain enforced on every table; these grants allow
-- PostgREST roles to evaluate RLS instead of failing with "permission denied for table".

grant usage on schema public to anon, authenticated, service_role;

-- profiles: authenticated users can read/insert/update their own row (RLS enforced)
grant select, insert, update on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

-- devices: authenticated users can only read safe columns of their own rows (never device_token_hash)
grant select (
  id,
  user_id,
  device_name,
  client_version,
  status,
  remote_screenshots_enabled,
  has_saved_region,
  last_heartbeat_at,
  last_connected_at,
  created_at,
  updated_at
) on table public.devices to authenticated;
grant all on table public.devices to service_role;

-- device_pairing_codes: strictly backend service_role only
grant all on table public.device_pairing_codes to service_role;

-- discord_guilds & discord_channels: own rows via RLS + backend service_role
grant select, insert, update, delete on table public.discord_guilds to authenticated;
grant all on table public.discord_guilds to service_role;

grant select, insert, update, delete on table public.discord_channels to authenticated;
grant all on table public.discord_channels to service_role;

-- screenshot_requests: authenticated users can read own history; backend writes via service_role
grant select on table public.screenshot_requests to authenticated;
grant all on table public.screenshot_requests to service_role;
