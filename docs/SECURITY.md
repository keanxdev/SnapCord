# SnapCord Security & Privacy Specification

Security and user consent are foundational requirements of SnapCord, not afterthoughts.

## 1. Threat Model & Core Guarantees

| Risk | Mitigation |
|---|---|
| Unauthorized user captures someone else's PC | Every Discord request is bound to the caller's immutable Discord User ID, verified against the linked Supabase account, authorized guild/channel, and device ownership. |
| Silent / covert screen spying | Desktop has an explicit **Allow Remote Screenshots** toggle that defaults to **OFF**. Requests are rejected locally with `PERMISSION_DISABLED` when OFF. No periodic capture or screen recording exists. |
| Stolen desktop config exposes credentials | Device tokens are protected locally with **Windows DPAPI** (`DataProtectionScope.CurrentUser`), never stored in plaintext config files. Neither the Discord bot token nor Supabase service-role key ever exists on the desktop. |
| Public exposure of private screenshots | Discord `/screenshot` responses default to **ephemeral** (visible only to the requesting user). Screenshots are never stored in PostgreSQL or exposed via public URLs; temporary bytes are discarded immediately after delivery. |
| Replay or forged screenshot uploads | Every capture uses a single-use server-issued UUID `requestId` with a short expiration TTL, authenticated by the owning device's bearer token. Duplicate uploads are rejected. |
| Scope creep into remote control / macros | Strictly forbidden by project policy. The desktop client exposes no shell, input injection, window hook, file transfer, or remote execution capability. |

## 2. Credential Management

| Secret / Credential | Location | Storage / Protection |
|---|---|---|
| Discord Bot Token | `apps/server` only | Host secret environment variable (`DISCORD_BOT_TOKEN`). Never in `apps/web`, `apps/desktop`, or Git. |
| Supabase Service-Role Key | `apps/server` only | Host secret environment variable (`SUPABASE_SERVICE_ROLE_KEY`). Never in `apps/web`, `apps/desktop`, or Git. |
| Supabase Publishable (Anon) Key | `apps/web` | Public client key (`VITE_SUPABASE_PUBLISHABLE_KEY`), strictly protected by PostgreSQL Row Level Security (RLS). |
| Device Pairing Code | `apps/server` -> `apps/web` -> `apps/desktop` | Cryptographically random, single-use, short-lived (10 min TTL), stored hashed (SHA-256 / HMAC) in PostgreSQL, invalidated immediately on use or expiry. |
| Desktop Device Token | `apps/desktop` & `apps/server` | Unique per device, high-entropy random token. Stored hashed in PostgreSQL (`device_token_hash`), stored locally on Windows using **DPAPI**, revocable and rotatable from the dashboard. |

### Absolute Credential Rules
- Never commit `.env`, `.env.local`, or real secrets to Git.
- Never print tokens, pairing codes, or authorization headers in application logs.
- Never include credentials in error messages or Discord replies.

## 3. Identity & Authentication

- **Website:** Supabase Auth with Discord OAuth2 provider. Validate OAuth state and redirect URIs.
- **Immutable Identifier:** Always key Discord identity on the immutable **Discord User ID** (snowflake), never on Discord username or display name.
- **Desktop:** Connects outbound over TLS (`wss://`) presenting its per-device token. Never opens an inbound listening port.

## 4. Authorization Checks for `/screenshot`

All of the following MUST pass before a capture request is dispatched:
1. Caller has a verified linked SnapCord account matching their immutable Discord User ID.
2. Target `guild_id` and `channel_id` are authorized by that user in SnapCord settings.
3. User has a paired, non-revoked desktop device that is currently online.
4. Per-user and per-device rate limits are not exceeded.
5. Desktop client locally confirms **Allow Remote Screenshots** is **ON** and a valid region is saved.

## 5. Abuse & Resource Limits

- Per-user and per-device sliding-window rate limits on `/screenshot` and pairing code generation.
- Maximum image dimensions: `7680 x 4320` physical pixels; minimum: `16 x 16`.
- Maximum upload payload size: `8 MiB`; strict `image/png` MIME and PNG magic-byte verification.
- Bounded capture request timeout (e.g., 20–30 seconds) with automatic expiration and cleanup.
