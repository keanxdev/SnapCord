# SnapCord Security & Privacy Specification

Security and user consent are foundational requirements of SnapCord, not afterthoughts.

## 1. Threat Model & Core Guarantees

| Risk | Mitigation |
|---|---|
| Unauthorized user captures someone else's PC | Every Discord interaction is cryptographically verified (Ed25519) and bound to the caller's immutable Discord User ID, verified against the linked Supabase account, authorized guild/channel, and device ownership. |
| Forged Discord interaction requests | `POST /api/discord/interactions` verifies `X-Signature-Ed25519` and `X-Signature-Timestamp` against the raw request body using `DISCORD_PUBLIC_KEY` before any processing. Unsigned or invalid requests are rejected with `401`. |
| Silent / covert screen spying | Desktop has an explicit **Allow Remote Screenshots** toggle that defaults to **OFF**. Requests are rejected locally with `PERMISSION_DISABLED` when OFF. No periodic capture or screen recording exists. |
| Stolen desktop config exposes credentials | Device tokens are protected locally with **Windows DPAPI** (`DataProtectionScope.CurrentUser`), never stored in plaintext config files. Neither the Discord bot token, Discord public key, nor Supabase service-role key ever exists on the desktop. |
| Public exposure of private screenshots | Discord `/screenshot` responses default to **ephemeral** (visible only to the requesting user). Screenshots are uploaded only to a **private** Supabase Storage bucket via short-lived signed upload URLs, never stored in PostgreSQL or exposed via public URLs, and deleted immediately after Discord delivery. |
| Replay or forged screenshot uploads | Every capture uses a single-use server-issued UUID `requestId` with a short expiration TTL, authenticated by the owning device's bearer token. Signed upload URLs are scoped to a single `<user_id>/<request_id>.png` path, and duplicate completions are rejected. |
| Scope creep into remote control / macros | Strictly forbidden by project policy. The desktop client exposes no shell, input injection, window hook, file transfer, or remote execution capability. |

## 2. Credential Management

| Secret / Credential | Location | Storage / Protection |
|---|---|---|
| Discord Bot Token | Vercel Functions (server env) only | Host secret environment variable (`DISCORD_BOT_TOKEN`). Never in `apps/web` client bundles, `apps/desktop`, or Git. |
| Discord Application Public Key & Client ID | Vercel Functions (server env) only | Host environment variables (`DISCORD_PUBLIC_KEY`, `DISCORD_CLIENT_ID`). Used for Ed25519 verification and REST follow-ups. |
| Supabase Service-Role Key | Vercel Functions (server env) only | Host secret environment variable (`SUPABASE_SERVICE_ROLE_KEY`). Never in `apps/web` client bundles, `apps/desktop`, or Git. |
| Supabase Publishable (Anon) Key | `apps/web` | Public client key (`VITE_SUPABASE_PUBLISHABLE_KEY`), strictly protected by PostgreSQL Row Level Security (RLS). |
| Device Pairing Code | Vercel Functions -> `apps/web` -> `apps/desktop` | Cryptographically random, single-use, short-lived (10 min TTL), stored hashed (SHA-256 / HMAC) in PostgreSQL, invalidated immediately on use or expiry. |
| Desktop Device Token | `apps/desktop` & Vercel Functions | Unique per device, high-entropy random token. Stored hashed in PostgreSQL (`device_token_hash`), stored locally on Windows using **DPAPI**, revocable and rotatable from the dashboard. |
| Discord Interaction Token | `screenshot_requests` (ephemeral server-only column) | Stored temporarily to send delayed Discord REST follow-up, revoked from client roles via column privileges, and cleared immediately after completion, failure, or expiry. |

### Absolute Credential Rules
- Never commit `.env`, `.env.local`, or real secrets to Git.
- Never print tokens, pairing codes, signed upload URLs, or authorization headers in application logs.
- Never include credentials in error messages or Discord replies.

## 3. Identity & Authentication

- **Website:** Supabase Auth with Discord OAuth2 provider. Validate OAuth state and redirect URIs.
- **Immutable Identifier:** Always key Discord identity on the immutable **Discord User ID** (snowflake), never on Discord username or display name.
- **Desktop:** Connects exclusively via authenticated outbound **HTTPS** requests (periodic polling every 3–5 s with bounded exponential backoff, plus short-lived signed HTTPS Storage uploads) presenting its per-device bearer token. Never opens an inbound listening port.

## 4. Authorization Checks for `/screenshot`

All of the following MUST pass before a capture request is queued:
1. Discord interaction passes Ed25519 signature verification.
2. Caller has a verified linked SnapCord account matching their immutable Discord User ID.
3. Target `guild_id` and `channel_id` are authorized by that user in SnapCord settings.
4. User has a paired, non-revoked desktop device that has checked in within the active heartbeat window.
5. Per-user and per-device rate limits are not exceeded.
6. Desktop client locally confirms **Allow Remote Screenshots** is **ON** and a valid region is saved before capturing.

## 5. Abuse, Storage & Resource Limits

- Per-user and per-device sliding-window rate limits on `/screenshot` and pairing code generation.
- Maximum image dimensions: `7680 x 4320` physical pixels; minimum: `16 x 16`.
- Maximum upload payload size: `8 MiB`; strict `image/png` MIME and PNG magic-byte verification.
- Private Supabase Storage bucket (`temporary-screenshots`) enforces `public = false`, zero cross-account access, short-lived signed upload tokens, and immediate object deletion after Discord delivery.
- Bounded capture request timeout (e.g., 30–45 seconds to accommodate polling + capture + upload) with automatic expiration and cleanup.
