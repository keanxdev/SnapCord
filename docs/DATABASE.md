# SnapCord Database & Private Storage Specification

## 1. Supabase Project

- **Project Name:** SnapCord
- **Project Reference:** `kixofatnvkympeijukpf`
- **Project URL:** `https://kixofatnvkympeijukpf.supabase.co`
- **Dashboard:** `https://supabase.com/dashboard/project/kixofatnvkympeijukpf`

### Remote Inspection & Migration Status

- **Verified Dedicated Empty Database:** Inspected remote Supabase project `SnapCord` (`kixofatnvkympeijukpf`) via Supabase CLI `v3.6.0` (`supabase inspect db table-stats --remote` -> 0 pre-existing tables).
- **Applied Additive Migrations:**
  - `20261217000001_create_profiles.sql` (`profiles` + Discord sync trigger + RLS)
  - `20261217000002_create_devices_and_pairing.sql` (`devices` + `device_pairing_codes` + RLS + column-level `device_token_hash` revoke)
  - `20261217000003_create_discord_guilds_and_channels.sql` (`discord_guilds` + `discord_channels` + RLS)
  - `20261217000004_create_screenshot_requests.sql` (`screenshot_requests` metadata ledger + RLS; zero image bytes)
- **Planned Additive Migration (Serverless Polling & Storage Architecture):**
  - Extend `devices` with persisted `remote_screenshots_enabled` and `has_saved_region` booleans (updated on authenticated HTTPS poll/heartbeat since there is no in-memory server state).
  - Extend `screenshot_requests` with serverless interaction follow-up & temporary storage metadata (`interaction_token`, `storage_object_path`, `claimed_at`) so stateless Vercel Functions can coordinate polling, signed uploads, Discord REST follow-ups, and cleanup.
  - Provision private Supabase Storage bucket `temporary-screenshots` (`public = false`, `file_size_limit = 8388608`, `allowed_mime_types = ['image/png']`) with strict deny-all public access policies (service-role signed upload/read/delete only).

## 2. Normalized PostgreSQL Schema

> **Invariant:** Never store binary screenshot contents in PostgreSQL.

### `profiles`
Stores the verified mapping between Supabase `auth.users(id)` and the user's immutable Discord identity.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK, FK -> `auth.users(id)` ON DELETE CASCADE |
| `discord_user_id` | `text` | `UNIQUE NOT NULL` (immutable Discord snowflake) |
| `discord_username` | `text` | `NOT NULL` (display metadata only) |
| `discord_avatar` | `text` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### `devices`
Paired Windows desktop installations owned by a user.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL`, FK -> `profiles(id)` ON DELETE CASCADE |
| `device_name` | `text` | `NOT NULL` |
| `device_token_hash` | `text` | `UNIQUE NOT NULL` (SHA-256/HMAC hash; never exposed to `apps/web`) |
| `client_version` | `text` | nullable |
| `status` | `text` | `NOT NULL CHECK (status IN ('online','offline','revoked'))` |
| `remote_screenshots_enabled` | `boolean` | `NOT NULL DEFAULT false` (reported via desktop HTTPS poll/heartbeat) |
| `has_saved_region` | `boolean` | `NOT NULL DEFAULT false` (reported via desktop HTTPS poll/heartbeat) |
| `last_heartbeat_at` | `timestamptz` | nullable (used to derive live online/offline status in serverless API) |
| `last_connected_at` | `timestamptz` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### `device_pairing_codes`
Short-lived, single-use codes used to link a desktop client to an account.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL`, FK -> `profiles(id)` ON DELETE CASCADE |
| `code_hash` | `text` | `UNIQUE NOT NULL` |
| `expires_at` | `timestamptz` | `NOT NULL` |
| `used_at` | `timestamptz` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### `discord_guilds`
Discord servers authorized by the user for remote screenshot requests.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL`, FK -> `profiles(id)` ON DELETE CASCADE |
| `guild_id` | `text` | `NOT NULL` |
| `guild_name` | `text` | nullable |
| `authorized` | `boolean` | `NOT NULL DEFAULT true` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| *Constraint* | | `UNIQUE (user_id, guild_id)` |

### `discord_channels`
Authorized Discord channels within an authorized guild.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `guild_id` | `uuid` | `NOT NULL`, FK -> `discord_guilds(id)` ON DELETE CASCADE |
| `channel_id` | `text` | `NOT NULL` |
| `authorized` | `boolean` | `NOT NULL DEFAULT true` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| *Constraint* | | `UNIQUE (guild_id, channel_id)` |

### `screenshot_requests`
Authoritative request queue and metadata ledger for in-flight and completed screenshot requests (no binary image data).

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL`, FK -> `profiles(id)` ON DELETE CASCADE |
| `device_id` | `uuid` | `NOT NULL`, FK -> `devices(id)` ON DELETE CASCADE |
| `discord_user_id` | `text` | `NOT NULL` |
| `guild_id` | `text` | `NOT NULL` |
| `channel_id` | `text` | `NOT NULL` |
| `status` | `text` | `NOT NULL CHECK (status IN ('pending','capturing','completed','failed','expired'))` |
| `interaction_token` | `text` | nullable; server-only Discord interaction follow-up token (column revoked from `authenticated`/`anon` roles; cleared immediately on completion/failure/expiry) |
| `storage_object_path` | `text` | nullable; temporary private Storage path (`<user_id>/<request_id>.png`), cleared after object deletion |
| `claimed_at` | `timestamptz` | nullable; timestamp when desktop claimed the pending request |
| `requested_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `completed_at` | `timestamptz` | nullable |
| `expires_at` | `timestamptz` | `NOT NULL` |
| `failure_reason` | `text` | nullable |

## 3. Private Supabase Storage (`temporary-screenshots`)

Temporary screenshot uploads use a dedicated **private** Supabase Storage bucket:

- **Bucket Name:** `temporary-screenshots`
- **Public Access:** `false` (strictly private — never expose public URLs).
- **Object Path Convention:** `<user_id>/<request_id>.png`
- **File Size Limit:** `8 MiB` (`8388608` bytes).
- **Allowed MIME Types:** `image/png` only.
- **Upload Flow:** Vercel Functions verify device & request ownership, then issue a short-lived signed upload URL (`createSignedUploadUrl`) scoped to that single object path.
- **Read & Cleanup Flow:** On completion, Vercel Functions download the object using the service role, validate PNG magic bytes/dimensions/size, forward it as an ephemeral Discord attachment, and **immediately delete** the Storage object.
- **Cross-Account Isolation:** No `anon` or `authenticated` Storage policies grant read/list/write access; all object access is brokered through server-side ownership checks and short-lived single-object signed upload tokens.

## 4. Row Level Security (RLS) Policy Plan

- Enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on every table.
- **`profiles`:** Users can `SELECT` and `UPDATE` only their own row (`auth.uid() = id`).
- **`devices`:** Users can `SELECT` their own devices (`auth.uid() = user_id`), excluding `device_token_hash` via column-level privilege revocation. Writes (`INSERT`/`UPDATE`/`DELETE`) are mediated by Vercel Functions using the service role.
- **`device_pairing_codes`:** No direct client access; managed exclusively by Vercel Functions with the service role.
- **`discord_guilds` & `discord_channels`:** Users can `SELECT`/`INSERT`/`UPDATE`/`DELETE` only rows belonging to `auth.uid()`.
- **`screenshot_requests`:** Users can `SELECT` only their own rows (`auth.uid() = user_id`), excluding `interaction_token` via column-level privilege revocation; inserts/updates are performed exclusively by Vercel Functions with the service role.

## 5. Migration Safety Rules & Discord OAuth / Interactions Setup

- All migrations live under `supabase/migrations/`.
- Prefer additive migrations; never drop tables or reset the remote database (`supabase db reset` is forbidden on remote).
- Verify RLS cross-account isolation before marking any database milestone complete.

### Required Discord & Supabase Configuration

1. **Discord Developer Portal — OAuth2 (`OAuth2 -> General -> Redirects`):**
   - Add `https://kixofatnvkympeijukpf.supabase.co/auth/v1/callback`
2. **Discord Developer Portal — Interactions Endpoint (`General Information -> Interactions Endpoint URL`):**
   - Set to `https://<your-vercel-domain>/api/discord/interactions`
   - Copy the application's **Public Key** into Vercel env var `DISCORD_PUBLIC_KEY` (required for Ed25519 verification).
3. **Supabase Dashboard (`Authentication -> Providers -> Discord`):**
   - Enable Discord provider and enter your Discord `Client ID` and `Client Secret` (never commit these to Git).
4. **Supabase Dashboard (`Authentication -> URL Configuration`):**
   - Add local redirect URL: `http://localhost:5173/auth/callback`
   - Add production Vercel redirect URL: `https://<your-vercel-domain>/auth/callback`
