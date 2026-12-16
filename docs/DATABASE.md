# SnapCord Database Specification

## 1. Supabase Project

- **Project Name:** SnapCord
- **Project Reference:** `kixofatnvkympeijukpf`
- **Project URL:** `https://kixofatnvkympeijukpf.supabase.co`
- **Dashboard:** `https://supabase.com/dashboard/project/kixofatnvkympeijukpf`

### Pre-Migration Inspection Status (M0)

> **Status: Pending Remote Inspection**
> During M0, the `supabase` CLI was not yet installed locally, and the Supabase MCP server returned `MCP error -32600: You do not have permission to perform this action` for `kixofatnvkympeijukpf`.
>
> **Required before M2 migrations:**
> 1. Install the official Supabase CLI.
> 2. Authenticate (`supabase login`) and link (`supabase link --project-ref kixofatnvkympeijukpf`).
> 3. Inspect existing tables, migrations, RLS policies, and Auth providers.
> 4. If the database is shared with another application, prefix all SnapCord tables with `snapcord_` (e.g., `snapcord_profiles`). If confirmed dedicated and empty, use the standard table names below.

## 2. Planned Normalized Schema

> **Invariant:** Never store screenshot image bytes in PostgreSQL.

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
| `last_heartbeat_at` | `timestamptz` | nullable |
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
Metadata ledger for tracking in-flight and completed screenshot requests (no image data).

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL`, FK -> `profiles(id)` ON DELETE CASCADE |
| `device_id` | `uuid` | `NOT NULL`, FK -> `devices(id)` ON DELETE CASCADE |
| `discord_user_id` | `text` | `NOT NULL` |
| `guild_id` | `text` | `NOT NULL` |
| `channel_id` | `text` | `NOT NULL` |
| `status` | `text` | `NOT NULL CHECK (status IN ('pending','capturing','completed','failed','expired'))` |
| `requested_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `completed_at` | `timestamptz` | nullable |
| `expires_at` | `timestamptz` | `NOT NULL` |
| `failure_reason` | `text` | nullable |

## 3. Row Level Security (RLS) Policy Plan

- Enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on every table.
- **`profiles`:** Users can `SELECT` and `UPDATE` only their own row (`auth.uid() = id`).
- **`devices`:** Users can `SELECT` their own devices (`auth.uid() = user_id`), excluding `device_token_hash` via column/view or backend API projection. Writes (`INSERT`/`UPDATE`/`DELETE`) are mediated by `apps/server` using the service role.
- **`device_pairing_codes`:** No direct client access; managed exclusively by `apps/server` with the service role.
- **`discord_guilds` & `discord_channels`:** Users can `SELECT`/`INSERT`/`UPDATE`/`DELETE` only rows belonging to `auth.uid()`.
- **`screenshot_requests`:** Users can `SELECT` only their own rows (`auth.uid() = user_id`); inserts/updates performed only by `apps/server`.

## 4. Migration Safety Rules & Discord OAuth Setup

- All migrations live under `supabase/migrations/`.
- **M2 Migration authored:** `supabase/migrations/20261217000001_create_profiles.sql` (creates `public.profiles`, `updated_at` trigger, `auth.users` Discord identity sync trigger, and strict `auth.uid() = id` RLS policies).
  - *Not yet pushed remotely:* Inspect `kixofatnvkympeijukpf` via `supabase` CLI first before running `supabase db push`.
- Prefer additive migrations; never drop tables or reset the remote database (`supabase db reset` is forbidden on remote).
- Verify RLS cross-account isolation before marking any database milestone complete.

### Required Discord OAuth Configuration (Supabase + Discord Developer Portal)

1. **Discord Developer Portal** (OAuth2 -> General -> Redirects):
   - Add `https://kixofatnvkympeijukpf.supabase.co/auth/v1/callback`
2. **Supabase Dashboard** (`Authentication -> Providers -> Discord`):
   - Enable Discord provider and enter your Discord `Client ID` and `Client Secret` (never commit these to Git).
3. **Supabase Dashboard** (`Authentication -> URL Configuration`):
   - Add local redirect URL: `http://localhost:5173/auth/callback`
   - Add production Vercel redirect URL once deployed: `https://<your-domain>/auth/callback`
