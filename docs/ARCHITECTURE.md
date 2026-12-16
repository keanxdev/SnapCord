# SnapCord System Architecture

## 1. High-Level Overview

SnapCord consists of three distinct applications backed by Supabase (Auth + PostgreSQL):

1. **Website (`apps/web`)** — React + TypeScript + Vite + Tailwind CSS SPA deployed on Vercel. Handles Discord OAuth2 sign-in via Supabase Auth, account dashboard, device pairing code generation, device management, authorized Discord server/channel settings, and Windows installer downloads.
2. **Windows Desktop Client (`apps/desktop`)** — Native C# WPF (`.NET 8` LTS) application. Handles interactive screen-region selection, local physical-pixel coordinate storage, Windows screenshot capture, PNG encoding, Windows DPAPI credential storage, system tray background operation, and an authenticated outbound WSS connection to the backend. It **never** opens a public listening port on the user's machine.
3. **Backend & Centralized Discord Bot (`apps/server`)** — Persistent Node.js + TypeScript service (Fastify + `ws` + Discord.js). Operates the single official SnapCord Discord bot, manages desktop WebSocket connections and heartbeats, validates pairing codes, enforces authorization and rate limits, routes screenshot requests, validates uploaded PNGs, and delivers ephemeral Discord attachments.

## 2. System Topology

```mermaid
flowchart TD
    User["Discord User (/screenshot, /status)"] -->|Slash Command| Discord["Discord API & Gateway"]
    Discord <-->|Discord.js Gateway & REST| Server["Node.js Backend (apps/server)"]
    Web["Website & Dashboard (apps/web)"] <-->|HTTPS REST + Supabase Auth| Server
    Web <-->|Supabase Auth / RLS Read| Supabase["Supabase (Auth + PostgreSQL)"]
    Server <-->|Service Role| Supabase
    Desktop["Windows Desktop Client (apps/desktop)"] <-->|Authenticated Outbound WSS| Server
    Desktop -->|Authenticated HTTPS PNG Upload| Server
```

## 3. End-to-End Screenshot Request Flow (M5)

```mermaid
sequenceDiagram
    participant U as Discord User
    participant B as Official Discord Bot (apps/server)
    participant DB as Supabase PostgreSQL
    participant D as Windows Desktop (apps/desktop)

    U->>B: /screenshot
    B->>DB: Verify Discord user ID, authorized guild/channel, linked online device
    B->>DB: Create screenshot_request (status=pending, short TTL)
    B->>D: WSS capture.request (requestId, region="saved", expiresAt)
    D->>D: Check local Allow Remote Screenshots == ON & saved region exists
    D-->>B: WSS capture.started (requestId)
    D->>D: Capture physical-pixel region -> PNG bytes
    D->>B: HTTPS POST /api/v1/captures/{requestId}/upload (Bearer deviceToken, image/png)
    B->>B: Validate requestId, device ownership, PNG magic bytes, dimensions, size <= 8 MiB
    D-->>B: WSS capture.completed (requestId, width, height, mimeType)
    B->>U: Ephemeral Discord reply with PNG attachment
    B->>B: Discard temporary PNG buffer immediately
    B->>DB: Update screenshot_request (status=completed)
```

## 4. Ownership Boundaries

| Component | Owns | Must Not Own |
|---|---|---|
| `apps/web` | Landing page, Discord OAuth UI, dashboard, pairing code display, guild/channel config UI, downloads | Service-role keys, Discord bot token, desktop capture logic |
| `apps/desktop` | Screen-region overlay, DPI/monitor math, native capture engine, PNG preview, local consent toggle, DPAPI token storage, outbound WSS | Supabase service-role key, Discord bot token, macro/input automation |
| `apps/server` | Discord bot connection, slash commands, pairing code validation, device auth, WSS hub, request routing, upload validation, rate limiting | Permanent screenshot storage, client-side UI |
| `packages/contracts` | Shared TypeScript types for REST, WSS, and region schemas | Runtime secrets, framework-specific code |
| `supabase/` | Additive SQL migrations and PostgreSQL RLS policies | Screenshot binary payloads |

## 5. Hosting Constraints

- **Website (`apps/web`):** Static/SPA hosting on Vercel.
- **Backend (`apps/server`):** Must run on persistent infrastructure capable of holding long-lived WebSocket connections (desktop clients) and the Discord.js Gateway connection. **Never** deploy `apps/server` as stateless serverless functions.
- **Database & Auth:** Existing Supabase project `kixofatnvkympeijukpf`.
