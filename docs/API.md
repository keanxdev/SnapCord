# SnapCord API & WebSocket Protocol Specification

Shared TypeScript definitions live in [`packages/contracts/src/`](../packages/contracts/src/index.ts).

## 1. REST API (Planned for M3–M5)

Base path: `/api/v1`

### Authentication Modes
- **User Session Auth (Website -> Backend):** `Authorization: Bearer <supabase_access_token>` verified server-side against Supabase Auth.
- **Device Auth (Desktop -> Backend):** `Authorization: Bearer <device_token>` matched against `devices.device_token_hash` for non-revoked devices.

### Planned Endpoints

| Method | Path | Auth | Milestone | Purpose |
|---|---|---|---|---|
| `GET` | `/api/v1/health` | Public | M3 | Liveness & version check |
| `POST` | `/api/v1/pairing-codes` | User Session | M3 | Generate single-use 10-minute pairing code |
| `POST` | `/api/v1/devices/pair` | Pairing Code | M3 | Redeem pairing code, register device, issue device token |
| `GET` | `/api/v1/devices` | User Session | M3 | List user's paired devices and real connection status |
| `POST` | `/api/v1/devices/:deviceId/revoke` | User Session | M3 | Revoke a paired device token and close its active WSS session |
| `POST` | `/api/v1/devices/:deviceId/rotate-token` | User Session | M3 | Rotate a device credential |
| `GET` | `/api/v1/discord/guilds` | User Session | M4 | List authorized guilds and channels |
| `PUT` | `/api/v1/discord/guilds/:guildId` | User Session | M4 | Authorize or revoke a guild/channel |
| `POST` | `/api/v1/captures/:requestId/upload` | Device Token | M5 | Authenticated PNG upload (`Content-Type: image/png`, max 8 MiB) |

## 2. Desktop WebSocket Protocol (`wss://<backend>/ws/device`)

- **Transport:** Authenticated outbound TLS WebSocket initiated by `apps/desktop`.
- **Auth:** `Authorization: Bearer <device_token>` header during WebSocket handshake.
- **Protocol Version:** `version: 1` (`WS_PROTOCOL_VERSION`).
- **Heartbeat Interval:** Desktop sends `device.heartbeat` every **20 seconds**; server responds with `device.heartbeat.ack` and marks a device offline if heartbeats time out.
- **Reconnection:** Exponential backoff with jitter on disconnect.

### Message Types

#### Server -> Desktop: `capture.request`
```json
{
  "type": "capture.request",
  "version": 1,
  "requestId": "UUID",
  "region": "saved",
  "expiresAt": "2026-01-01T00:00:30.000Z"
}
```

#### Desktop -> Server: `device.heartbeat`
```json
{
  "type": "device.heartbeat",
  "version": 1,
  "clientVersion": "0.1.0",
  "remoteScreenshotsEnabled": false,
  "hasSavedRegion": true,
  "sentAt": "2026-01-01T00:00:00.000Z"
}
```

#### Desktop -> Server: `capture.started`
```json
{
  "type": "capture.started",
  "version": 1,
  "requestId": "UUID"
}
```

#### Desktop -> Server: `capture.completed`
```json
{
  "type": "capture.completed",
  "version": 1,
  "requestId": "UUID",
  "width": 800,
  "height": 600,
  "mimeType": "image/png"
}
```

#### Desktop -> Server: `capture.failed`
```json
{
  "type": "capture.failed",
  "version": 1,
  "requestId": "UUID",
  "code": "PERMISSION_DISABLED",
  "message": "Remote screenshots are disabled on this PC."
}
```

## 3. Capture Request Lifecycle

1. Discord user invokes `/screenshot`.
2. Backend validates user, guild/channel, linked online device, and rate limits.
3. Backend inserts `screenshot_requests` row (`status = pending`, bounded `expires_at`).
4. Backend sends `capture.request` over the device's active WSS socket.
5. Desktop validates local `Allow Remote Screenshots == ON` and saved region; sends `capture.started` (or `capture.failed`).
6. Desktop captures physical-pixel region -> PNG -> uploads via `POST /api/v1/captures/:requestId/upload`.
7. Backend validates active `requestId`, device ownership, PNG header, dimensions, and size <= 8 MiB.
8. Backend sends ephemeral Discord attachment, immediately discards PNG buffer, and updates `screenshot_requests` (`status = completed`).
9. Requests not completed before `expires_at` transition to `expired` and any late upload is rejected.
