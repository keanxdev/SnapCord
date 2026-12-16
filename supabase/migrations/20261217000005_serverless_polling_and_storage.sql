-- SnapCord M6 Additive Migration: Serverless Polling Metadata & Private Temporary Storage Bucket
-- Target Supabase project: kixofatnvkympeijukpf
--
-- Rules:
--   - Additive only (non-destructive).
--   - Never store binary screenshot contents in PostgreSQL.
--   - interaction_token is server-only (revoked from anon/authenticated roles).
--   - temporary-screenshots Storage bucket is strictly private (public = false, 8 MiB, image/png only).

alter table public.screenshot_requests
  add column if not exists interaction_token text,
  add column if not exists storage_object_path text,
  add column if not exists claimed_at timestamptz;

-- Ensure anon/authenticated roles can never read Discord interaction follow-up tokens.
revoke select (interaction_token) on public.screenshot_requests from anon, authenticated;

-- Fast lookup for desktop HTTPS polling of pending requests.
create index if not exists idx_screenshot_requests_device_pending
  on public.screenshot_requests (device_id, status, expires_at)
  where status = 'pending';

-- Provision private Supabase Storage bucket for short-lived screenshot uploads.
-- No anon/authenticated storage.objects policies are created: all access is brokered
-- through server-side ownership checks, short-lived signed upload URLs, and service-role
-- fetch + immediate deletion after Discord delivery.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'temporary-screenshots',
  'temporary-screenshots',
  false,
  8388608,
  array['image/png']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 8388608,
  allowed_mime_types = array['image/png'];
