# SnapCord API & Desktop Polling Protocol Specification

Shared TypeScript definitions live in [`packages/contracts/src/`](../packages/contracts/src/index.ts).

All API routes are deployed as stateless **Vercel Functions** alongside the web application. There is **no** persistent Node.js server, **no** persistent WebSocket server, and **no** Discord Gateway connection.

## 1. Authentication Modes

- **Discord Interaction Auth (Discord -> Vercel):** Ed25519 signature verification using `X-Signature-Ed25519` and `X-Signature-Timestamp` headers against the raw request body and server-side `DISCORD_PUBLIC_KEY`.
- **User Session Auth (Website -> Vercel):** `Authorization: Bearer <supabase_access_token>` verified server-side against Supabase Auth.
- **Device Auth (Desktop -> Vercel):** `Authorization: Bearer <device_token>` matched against `devices.device_token_hash` for non-revoked devices.

## 2. Serverless API Endpoints (Vercel Functions)

### Discord HTTP Interactions Endpoint

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/discord/interactions` | Discord Ed25519 Signature | Handles Discord `PING`/`PONG` verification and `/screenshot`, `/status` slash commands; returns immediate deferred ephemeral ACK and dispatches follow-ups via Discord REST API |

> **Slash Command Registration:** Slash commands (`/screenshot`, `/status`) are registered via the Discord REST API (`PUT /applications/{application_id}/commands`) using server-side credentials. No permanently running Discord Gateway client is used.

### Application & Device REST Endpoints (`/api/v1`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Liveness & version check |
| `POST` | `/api/v1/pairing-codes` | User Session | Generate single-use 10-minute pairing code |
| `POST` | `/api/v1/devices/pair` | Pairing Code | Redeem pairing code, register device, issue device token |
| `GET` | `/api/v1/devices` | User Session | List user's paired devices and heartbeat-derived online/offline status |
| `POST` | `/api/v1/devices/:deviceId/revoke` | User Session | Revoke a paired device token (subsequent device polls immediately receive `401`) |
| `POST` | `/api/v1/devices/:deviceId/rotate-token` | User Session | Rotate a device credential |
| `POST` | `/api/v1/devices/heartbeat` | Device Token | Report liveness, `clientVersion`, `remoteScreenshotsEnabled`, and `hasSavedRegion` |
| `GET` | `/api/v1/devices/poll` | Device Token | Authenticated HTTPS poll returning the next authorized pending screenshot request (if any) and updating heartbeat metadata |
| `GET` | `/api/v1/discord/guilds` | User Session | List authorized guilds and channels |
| `PUT` | `/api/v1/discord/guilds/:guildId` | User Session | Authorize or revoke a guild/channel |
| `DELETE` | `/api/v1/discord/guilds/:guildId` | User Session | Remove a guild authorization |
| `POST` | `/api/v1/captures/:requestId/upload-url` | Device Token | Verify device/request ownership and return a short-lived signed upload URL for the private Supabase Storage bucket |
| `POST` | `/api/v1/captures/:requestId/complete` | Device Token | Validate the uploaded PNG in private Storage, deliver it as an ephemeral Discord REST follow-up attachment, and immediately delete the temporary object |
| `POST` | `/api/v1/captures/:requestId/fail` | Device Token | Report a local capture refusal or failure (e.g., `PERMISSION_DISABLED`, `NO_REGION_SELECTED`) and send an ephemeral Discord error follow-up |

## 3. Desktop HTTPS Polling Protocol

- **Transport:** Authenticated outbound HTTPS requests initiated by `apps/desktop` to Vercel Functions.
- **Polling Cadence:** Approximately every **3–5 seconds** while idle.
- **Failure Backoff:** Bounded exponential backoff with jitter during network failures or `5xx` responses (reset immediately on success).
- **Liveness / Online Status:** Derived from `devices.last_heartbeat_at` updated on every authenticated poll or heartbeat request. A device is considered offline once no poll/heartbeat has been received within the heartbeat timeout window.
- **Strict Local Validation:** The desktop client never accepts arbitrary remote commands. It only processes typed `saved`-region screenshot requests matching its own device, verifies `expiresAt`, and enforces local **Allow Remote Screenshots (ON/OFF)** (default OFF).
- **Optional Future Optimization:** Supabase Realtime may be evaluated later to reduce poll latency, but authenticated HTTPS polling against Supabase PostgreSQL is the authoritative baseline.

### Polling Payload Shapes

#### Desktop -> Vercel: `GET /api/v1/devices/poll` (or combined heartbeat query/headers)
Headers:
- `Authorization: Bearer <device_token>`
- `X-SnapCord-Client-Version: 1.0.0`
- `X-SnapCord-Remote-Enabled: true|false`
- `X-SnapCord-Has-Region: true|false`

Response (`200 OK`):
```json
{
  "serverTime": "2026-12-17T00:00:00.000Z",
  "nextPollMs": 4000,
  "pendingRequest": {
    "requestId": "UUID",
    "region": "saved",
    "expiresAt": "2026-12-17T00:00:45.000Z"
  }
}
```
When no request is pending, `pendingRequest` is `null`.

#### Desktop -> Vercel: `POST /api/v1/captures/:requestId/upload-url`
Response (`200 OK`):
```json
{
  "requestId": "UUID",
  "uploadUrl": "https://kixofatnvkympeijukpf.supabase.co/storage/v1/object/upload/sign/temporary-screenshots/...",
  "storagePath": "<user_id>/<request_id>.png",
  "expiresAt": "2026-12-17T00:01:00.000Z",
  "maxBytes": 8388608
}
```

#### Desktop -> Vercel: `POST /api/v1/captures/:requestId/complete`
Request body:
```json
{
  "width": 800,
  "height": 600,
  "mimeType": "image/png"
}
```

#### Desktop -> Vercel: `POST /api/v1/captures/:requestId/fail`
Request body:
```json
{
  "code": "PERMISSION_DISABLED",
  "message": "Remote screenshots are disabled on this PC."
}
```

## 4. End-to-End Screenshot Request Lifecycle

1. Discord receives `/screenshot` and sends a signed `POST /api/discord/interactions` to Vercel.
2. Vercel verifies the Ed25519 signature and timestamp.
3. Vercel immediately acknowledges/defers the interaction (ephemeral `Type 5`).
4. Vercel authenticates the caller's immutable Discord User ID, authorized guild/channel, linked device, and rate limits.
5. Vercel inserts a `pending` row in Supabase PostgreSQL `screenshot_requests` with a unique `requestId`, short `expires_at`, and interaction follow-up token.
6. Desktop polls `GET /api/v1/devices/poll` over authenticated HTTPS.
7. Desktop retrieves its authorized pending request (server marks it `capturing` to prevent duplicate delivery).
8. Desktop checks local `Allow Remote Screenshots == ON` and verifies a saved region exists; if not, calls `POST /api/v1/captures/:requestId/fail` with `PERMISSION_DISABLED` or `NO_REGION_SELECTED`.
9. Desktop captures the saved physical-pixel region as a PNG.
10. Desktop calls `POST /api/v1/captures/:requestId/upload-url` to obtain short-lived upload authorization for the private Supabase Storage bucket.
11. Desktop uploads the PNG bytes directly to private Supabase Storage using the signed URL.
12. Desktop calls `POST /api/v1/captures/:requestId/complete`; Vercel verifies the screenshot belongs to the outstanding request and device, fetches it via service role, and validates PNG magic bytes, dimensions (`16x16` to `7680x4320`), and size (`<= 8 MiB`).
13. Vercel sends the PNG as an ephemeral Discord attachment via the Discord REST API interaction follow-up endpoint.
14. Vercel immediately deletes the temporary PNG object from private Supabase Storage, clears the stored interaction token, and marks `screenshot_requests.status = 'completed'`.
15. Requests not completed before `expires_at` transition to `expired`; late upload-url or completion calls are rejected, and any orphaned temporary objects are cleaned up.
