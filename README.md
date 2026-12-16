# SnapCord

**SnapCord** is a screenshot-only Windows desktop utility with official Discord remote screenshot integration. Users select an exact screen region on their Windows PC, enable remote screenshot permission, and request an on-demand screenshot of that region using `/screenshot` through SnapCord's centralized Discord bot.

> **Strict Scope:** SnapCord is exclusively a screenshot utility. It contains **no** macro recording/playback, keyboard/mouse automation, game hooks, memory reading, OCR, or remote desktop control.

## Main Features

- **Native Windows Desktop Utility (`apps/desktop`):** C# WPF application with interactive dimmed-screen region selection, move/resize handles, physical-pixel DPI-aware coordinates, PNG preview, system tray operation, Windows DPAPI credential storage, authenticated outbound HTTPS polling (3–5 s idle with bounded exponential backoff), and an explicit **Allow Remote Screenshots (ON/OFF)** toggle (OFF by default).
- **Website & Serverless API (Vercel — `apps/web` + Vercel Functions):** React + TypeScript + Vite + Tailwind CSS site paired with stateless Vercel Functions providing Discord OAuth2 sign-in via Supabase Auth, device pairing, heartbeat-derived online/offline status, authorized Discord server/channel management, Discord HTTP Interactions (`POST /api/discord/interactions` with Ed25519 verification and REST follow-ups for `/screenshot` and `/status`), short-lived private Supabase Storage upload authorization, and ephemeral PNG attachment delivery with immediate cleanup.
- **Supabase (`kixofatnvkympeijukpf`):** Discord OAuth2 authentication, PostgreSQL with Row Level Security (authoritative `screenshot_requests` queue and device records), private Storage bucket (`temporary-screenshots`), and optional Realtime notifications.
- **GitHub Releases:** Versioned Windows installer distribution (`SnapCord-Setup-<version>-win-x64.exe`).

## Repository Structure

```text
SnapCord/
  apps/
    web/          # React + TypeScript + Vite + Tailwind CSS website & Vercel Functions API
    server/       # Legacy persistent Fastify/ws/discord.js backend (scheduled for Vercel Functions migration — see ADR-007)
    desktop/      # C# WPF (.NET 8 LTS) native Windows desktop client
  packages/
    contracts/    # Shared TypeScript REST, polling, capture, and region contracts
  supabase/
    migrations/   # Additive PostgreSQL migrations, RLS policies, and private Storage config
  docs/           # Architecture, roadmap, security, database, API, desktop, and ADRs
  GEMINI.md       # Persistent engineering rules and agent instructions
```

## Technology Stack

| Component | Stack |
|---|---|
| Website & Serverless API | React, TypeScript, Vite, Tailwind CSS, Supabase Auth, Vercel Functions (Discord HTTP Interactions + REST API) |
| Desktop | C#, WPF, .NET 8 (`net8.0-windows` LTS), Windows DPAPI, native Windows capture APIs, authenticated HTTPS polling |
| Auth, Database & Storage | Supabase Auth (Discord OAuth2), Supabase PostgreSQL with RLS, Private Supabase Storage (`kixofatnvkympeijukpf`) |
| Distribution | GitHub Releases (`keanxdev/SnapCord`) |
| Monorepo | pnpm workspaces (JS/TS) + `.sln`/`.csproj` (.NET) |

## Development Requirements

- **OS:** Windows 11 / Windows 10 (64-bit)
- **Node.js:** v22+ (detected locally: `v24.14.0`)
- **pnpm:** v10+ (`corepack pnpm`)
- **.NET SDK:** .NET 8 SDK or newer with `Microsoft.WindowsDesktop.App` 8.0+ (detected locally: SDK `9.0.201`, WindowsDesktop runtime `8.0.14` & `9.0.3`)
- **Git & GitHub CLI (`gh`):** Authenticated as `KeanCaballero` with access to `keanxdev/SnapCord`
- **Supabase CLI:** Workspace devDependency (`corepack pnpm exec supabase`)

## Development & Deployment Setup

1. Clone the repository:
   ```powershell
   git clone https://github.com/keanxdev/SnapCord.git
   cd SnapCord
   ```
2. Install JS/TS workspace dependencies:
   ```powershell
   corepack pnpm install
   ```
3. Copy environment templates for local development (never commit `.env` files):
   ```powershell
   Copy-Item apps\web\.env.example apps\web\.env.local
   ```
4. **Vercel Environment Variables (Serverless Functions — server-side only):**
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DISCORD_BOT_TOKEN`
   - `DISCORD_CLIENT_ID`
   - `DISCORD_PUBLIC_KEY` (for Ed25519 interaction signature verification)
5. **Discord Developer Portal:**
   - Set **Interactions Endpoint URL** to `https://<your-vercel-domain>/api/discord/interactions`.
   - Register `/screenshot` and `/status` via the Discord REST API.
   - Add OAuth2 Redirect URI `https://kixofatnvkympeijukpf.supabase.co/auth/v1/callback`.

## Build, Test & Packaging Commands (`v1.0.0`)

```powershell
# JavaScript / TypeScript workspaces
corepack pnpm -r typecheck
corepack pnpm -r test
corepack pnpm -r build

# Desktop application (Windows 10/11 + .NET 8+ SDK)
dotnet build apps/desktop/SnapCord.sln -c Release
dotnet test apps/desktop/SnapCord.sln -c Release
dotnet run --project apps/desktop/src/SnapCord.Desktop/SnapCord.Desktop.csproj

# Package Windows x64 single-file executable (and Inno Setup installer via apps/desktop/packaging/SnapCord.iss)
.\apps\desktop\packaging\publish-win-x64.ps1 -SelfContained
```

## Update Strategy (`v1.0.0`)

- Desktop releases follow Semantic Versioning (`MAJOR.MINOR.PATCH`) matching the published GitHub Releases artifact (`SnapCord-Setup-<version>-win-x64.exe`).
- `apps/desktop` sends its `clientVersion` in every authenticated HTTPS poll/heartbeat request so the backend can surface update notices in the web dashboard when a newer release is published.

## Documentation

- [GEMINI.md](GEMINI.md) — Project boundaries, coding conventions, and workflow rules
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Serverless system architecture and data flows
- [docs/ROADMAP.md](docs/ROADMAP.md) — Milestone tracker (M0–M6)
- [docs/SECURITY.md](docs/SECURITY.md) — Threat model, credentials, DPAPI, consent, and privacy
- [docs/DATABASE.md](docs/DATABASE.md) — Supabase PostgreSQL schema, RLS, private Storage, and migration rules
- [docs/API.md](docs/API.md) — Vercel Functions REST endpoints, Discord HTTP Interactions, and desktop HTTPS polling protocol
- [docs/DESKTOP.md](docs/DESKTOP.md) — WPF structure, overlay, capture engines, DPI rules, and HTTPS polling
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architecture Decision Records (ADRs)
