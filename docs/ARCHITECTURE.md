# SnapCord System Architecture

## 1. High-Level Overview

SnapCord consists of a Vercel-hosted web & serverless API deployment, a native Windows desktop utility, Supabase backend services, and GitHub Releases for installer distribution:

1. **Website & Serverless API (Vercel — `apps/web` + Vercel Functions)** — React + TypeScript + Vite + Tailwind CSS SPA paired with stateless Vercel Functions (`/api/discord/interactions` and `/api/v1/*`). Handles Discord OAuth2 sign-in via Supabase Auth, account dashboard, device pairing code generation, device management, authorized Discord server/channel settings, Discord HTTP Interactions (Ed25519 signature verification + slash commands + REST follow-ups), desktop HTTPS polling/heartbeat endpoints, short-lived private upload authorization, PNG validation, and ephemeral Discord attachment delivery.
2. **Windows Desktop Client (`apps/desktop`)** — Native C# WPF (`.NET 8` LTS) application. Handles interactive screen-region selection, local physical-pixel coordinate storage, Windows screenshot capture, PNG encoding, Windows DPAPI credential storage, system tray background operation, and **authenticated outbound HTTPS polling** (~3–5 s idle interval with bounded exponential backoff on network errors). It **never** opens a public listening port on the user's machine and does **not** require a persistent WebSocket connection.
3. **Supabase (`kixofatnvkympeijukpf`)** — Provides Discord OAuth2 authentication, PostgreSQL with Row Level Security (RLS) as the authoritative store for profiles, paired devices, authorized guilds/channels, and the `screenshot_requests` queue, plus a **private Supabase Storage bucket** (`temporary-screenshots`) for short-lived screenshot uploads. Optional Supabase Realtime notifications may be evaluated later, but are not a prerequisite.
4. **GitHub Releases (`keanxdev/SnapCord`)** — Hosts versioned Windows installer artifacts (`SnapCord-Setup-<version>-win-x64.exe`).

> **Architecture Constraints:** No Railway or paid persistent backend host, no persistent Node.js server process, no mandatory persistent WebSocket server/client, and no Discord Gateway connection (the bot processes slash commands via Discord HTTP Interactions without a live Gateway presence).

## 2. System Topology

```mermaid
flowchart TD
    User["Discord User (/screenshot, /status)"] -->|Slash Command| Discord["Discord API (HTTP Interactions & REST)"]
    Discord <-->|Signed HTTPS POST /api/discord/interactions & REST Follow-up| VercelAPI["Vercel Functions Serverless API"]
    Web["Website & Dashboard (apps/web on Vercel)"] <-->|HTTPS REST + Supabase Auth| VercelAPI
    Web <-->|Supabase Auth / RLS Read| SupabaseDB["Supabase (Auth + PostgreSQL RLS)"]
    VercelAPI <-->|Service Role| SupabaseDB
    VercelAPI <-->|Service Role: Signed Upload URL, Fetch & Delete| SupabaseStorage["Supabase Private Storage (temporary-screenshots)"]
    Desktop["Windows Desktop Client (apps/desktop)"] -->|Authenticated HTTPS Polling (3-5s) & Heartbeat| VercelAPI
    Desktop -->|Short-Lived Signed HTTPS PNG Upload| SupabaseStorage
```

## 3. End-to-End Screenshot Request Flow

```mermaid
sequenceDiagram
    participant U as Discord User
    participant Disc as Discord API
    participant V as Vercel Functions API
    participant DB as Supabase PostgreSQL
    participant ST as Supabase Private Storage
    participant D as Windows Desktop (apps/desktop)

    U->>Disc: /screenshot
    Disc->>V: POST /api/discord/interactions (Ed25519 signed)
    V->>V: Verify Ed25519 signature & timestamp
    V-->>Disc: Immediate deferred ephemeral ACK (Type 5)
    V->>DB: Verify immutable Discord user ID, authorized guild/channel, linked device, rate limits
    V->>DB: Insert screenshot_requests (status=pending, short TTL, interaction metadata)
    D->>V: Authenticated HTTPS poll (every 3-5s idle, Bearer deviceToken)
    V->>DB: Claim/return authorized pending request for device
    V-->>D: Pending request (requestId, region="saved", expiresAt)
    D->>D: Validate request, check local Allow Remote Screenshots == ON & saved region exists
    D->>D: Capture physical-pixel region -> PNG bytes
    D->>V: POST /api/v1/captures/{requestId}/upload-url (Bearer deviceToken)
    V->>DB: Verify requestId belongs to device and is active/unexpired
    V->>ST: Create short-lived signed upload URL (private bucket)
    V-->>D: Signed upload URL + storage path
    D->>ST: HTTPS PUT PNG bytes directly to private bucket
    D->>V: POST /api/v1/captures/{requestId}/complete (Bearer deviceToken)
    V->>ST: Retrieve uploaded object via service role
    V->>V: Verify ownership, PNG magic bytes, dimensions, size <= 8 MiB
    V->>Disc: REST Interaction Follow-up with ephemeral PNG attachment
    V->>ST: Delete temporary PNG object immediately
    V->>DB: Update screenshot_requests (status=completed, clear interaction token)
```

## 4. Ownership Boundaries

| Component | Owns | Must Not Own |
|---|---|---|
| `apps/web` (Vercel SPA) | Landing page, Discord OAuth UI, dashboard, pairing code display, guild/channel config UI, downloads | Service-role keys, Discord bot token, Discord public key/application secrets, desktop capture logic |
| Vercel Serverless API (`/api/*`) | Discord HTTP Interactions (`POST /api/discord/interactions`), Ed25519 signature verification, REST follow-ups, pairing codes, device auth, HTTPS polling & heartbeat, signed Storage upload auth, PNG validation, cleanup, rate limiting | Persistent Node.js server processes, permanent WebSocket hubs, Discord Gateway connections, permanent screenshot storage |
| `apps/desktop` | Screen-region overlay, DPI/monitor math, native capture engine, PNG preview, local consent toggle, DPAPI token storage, authenticated HTTPS polling (3–5 s with backoff) & signed PNG upload | Supabase service-role key, Discord bot token, persistent WebSocket requirement, macro/input automation |
| `packages/contracts` | Shared TypeScript types for REST API, desktop polling/heartbeat, capture lifecycle, and region schemas | Runtime secrets, framework-specific code |
| `supabase/` | Additive SQL migrations, PostgreSQL RLS policies, authoritative `screenshot_requests` queue, private `temporary-screenshots` Storage bucket | Public screenshot URLs, binary screenshot payloads in PostgreSQL |

## 5. Hosting & Deployment Structure

- **Vercel:** Hosts both the React website (`apps/web`) and the stateless serverless API (`Vercel Functions`), including `POST /api/discord/interactions` and `/api/v1/*`.
- **Supabase (`kixofatnvkympeijukpf`):** Hosts Discord OAuth2 Auth, PostgreSQL with RLS (profiles, devices, pairing codes, guilds/channels, `screenshot_requests` queue), private Storage bucket (`temporary-screenshots`), and optional Realtime notifications.
- **GitHub Releases (`keanxdev/SnapCord`):** Hosts versioned Windows installer executables (`SnapCord-Setup-<version>-win-x64.exe`).
- **Windows Desktop:** Installed locally by the user; communicates exclusively via outbound HTTPS requests to Vercel and short-lived signed HTTPS uploads to Supabase Storage.
