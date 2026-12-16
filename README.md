# SnapCord

**SnapCord** is a screenshot-only Windows desktop utility with official Discord remote screenshot integration. Users select an exact screen region on their Windows PC, enable remote screenshot permission, and request an on-demand screenshot of that region using `/screenshot` through SnapCord's centralized Discord bot.

> **Strict Scope:** SnapCord is exclusively a screenshot utility. It contains **no** macro recording/playback, keyboard/mouse automation, game hooks, memory reading, OCR, or remote desktop control.

## Main Features (Planned across M0–M6)

- **Native Windows Desktop Utility (`apps/desktop`):** C# WPF application with interactive dimmed-screen region selection, move/resize handles, physical-pixel DPI-aware coordinates, PNG preview, system tray operation, Windows DPAPI credential storage, and an explicit **Allow Remote Screenshots (ON/OFF)** toggle (OFF by default).
- **Website & Dashboard (`apps/web`):** React + TypeScript + Vite + Tailwind CSS site with Discord OAuth2 sign-in via Supabase Auth, device pairing, online/offline status, authorized Discord server/channel management, and Windows installer download.
- **Persistent Backend & Official Discord Bot (`apps/server`):** Node.js + TypeScript + Fastify + `ws` + Discord.js service providing pairing codes, authenticated outbound desktop WebSocket connections, heartbeat tracking, `/screenshot` and `/status` slash commands, and ephemeral PNG attachment delivery with zero permanent screenshot retention.

## Repository Structure

```text
SnapCord/
  apps/
    web/          # React + TypeScript + Vite + Tailwind CSS website (M2)
    server/       # Node.js + TypeScript + Fastify + ws + Discord.js backend (M3–M5)
    desktop/      # C# WPF (.NET 8 LTS) native Windows desktop client (M1, M3, M5, M6)
  packages/
    contracts/    # Shared TypeScript REST, WebSocket, and region contracts
  supabase/
    migrations/   # Additive PostgreSQL migrations and RLS policies (M2+)
  docs/           # Architecture, roadmap, security, database, API, desktop, and ADRs
  GEMINI.md       # Persistent engineering rules and agent instructions
```

## Technology Stack

| Component | Stack |
|---|---|
| Website | React, TypeScript, Vite, Tailwind CSS, Supabase Auth (Vercel) |
| Desktop | C#, WPF, .NET 8 (`net8.0-windows` LTS), Windows DPAPI, native Windows capture APIs |
| Backend & Bot | Node.js, TypeScript, Fastify, `ws`, Discord.js (persistent host) |
| Auth & Database | Supabase Auth (Discord OAuth2), Supabase PostgreSQL with RLS (`kixofatnvkympeijukpf`) |
| Monorepo | pnpm workspaces (JS/TS) + `.sln`/`.csproj` (.NET) |

## Development Requirements

- **OS:** Windows 11 / Windows 10 (64-bit)
- **Node.js:** v22+ (detected locally: `v24.14.0`)
- **pnpm:** v10+ (install via `corepack enable` or `npm install -g pnpm`)
- **.NET SDK:** .NET 8 SDK or newer with `Microsoft.WindowsDesktop.App` 8.0+ (detected locally: SDK `9.0.201`, WindowsDesktop runtime `8.0.14` & `9.0.3`)
- **Git & GitHub CLI (`gh`):** Authenticated as `KeanCaballero` with access to `keanxdev/SnapCord`
- **Supabase CLI:** Required starting in M2 to inspect and apply migrations to `kixofatnvkympeijukpf`

## Development Setup

1. Clone the repository:
   ```powershell
   git clone https://github.com/keanxdev/SnapCord.git
   cd SnapCord
   ```
2. Install JS/TS workspace dependencies (once `pnpm` is installed):
   ```powershell
   pnpm install
   ```
3. Copy environment templates for local development (never commit `.env` files):
   ```powershell
   Copy-Item apps\web\.env.example apps\web\.env.local
   Copy-Item apps\server\.env.example apps\server\.env
   ```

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
- `apps/desktop` sends its `clientVersion` in every `device.heartbeat` frame so the backend can surface update notices in the web dashboard when a newer release is published.

## Documentation

- [GEMINI.md](GEMINI.md) — Project boundaries, coding conventions, and workflow rules
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture and data flows
- [docs/ROADMAP.md](docs/ROADMAP.md) — Milestone tracker (M0–M6)
- [docs/SECURITY.md](docs/SECURITY.md) — Threat model, credentials, DPAPI, consent, and privacy
- [docs/DATABASE.md](docs/DATABASE.md) — Supabase PostgreSQL schema, RLS, and migration rules
- [docs/API.md](docs/API.md) — REST endpoints, WebSocket protocol, and request lifecycle
- [docs/DESKTOP.md](docs/DESKTOP.md) — WPF structure, overlay, capture engines, and DPI rules
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architecture Decision Records (ADRs)
