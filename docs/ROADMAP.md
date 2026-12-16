# SnapCord Development Roadmap

Milestones are executed strictly in order (`M0` through `M6`). Each milestone uses a dedicated feature branch merged into `main` via pull request after verification.

## Milestone Status Overview

| Milestone | Branch | Status | Target Focus |
|---|---|---|---|
| **M0** — Project Foundation and Engineering Setup | `feat/m0-project-foundation` | Completed (Supabase CLI / pnpm install pending before M2) | Environment audit, monorepo, contracts, docs, GitHub/Supabase verification |
| **M1** — Windows Screenshot Prototype | `feat/m1-screenshot-prototype` | Completed | Native WPF app, selection overlay, physical-pixel capture, PNG preview |
| **M2** — Website and Discord Account Authentication | `feat/m2-website-auth` | Completed (Migration applied remotely) | React website, Supabase Discord OAuth2, `profiles` migration + RLS, dashboard |
| **M3** — Device Pairing and Backend Connection | `feat/m3-device-pairing` | Completed (Migration applied remotely) | Pairing codes, DPAPI storage, Fastify API, WSS hub, heartbeat, revocation |
| **M4** — Discord Bot and Commands | `feat/m4-discord-bot` | Completed (Migration applied remotely) | Centralized Discord.js bot, `/screenshot` & `/status`, guild/channel auth, rate limits |
| **M5** — Complete Screenshot Integration | `feat/m5-screenshot-integration` | Completed (Migration applied remotely) | End-to-end Discord -> Backend -> Desktop -> PNG upload -> Discord attachment |
| **M6** — Hardening, Testing, Packaging, and Release | `feat/m6-release-hardening` | Completed (v1.0.0) | Multi-monitor & mixed-DPI, tray polish, security audit, Windows installer, v1.0 |

---

## M0 — Project Foundation and Engineering Setup

### Deliverables
- [x] Inspect workspace, OS, disk space, Node.js, Git, GitHub CLI, .NET SDK, and Visual Studio Build Tools
- [x] Verify GitHub auth (`KeanCaballero`) and repository access (`keanxdev/SnapCord`)
- [x] Initialize Git repository with `main` default branch and `feat/m0-project-foundation` feature branch
- [x] Create monorepo structure (`apps/web`, `apps/server`, `apps/desktop`, `packages/contracts`, `supabase/migrations`, `docs`)
- [x] Define initial shared TypeScript contracts in `packages/contracts`
- [x] Create `README.md`, `GEMINI.md`, and all `docs/*.md` baseline files
- [x] Create `.env.example` templates with placeholders only (no secrets committed)
- [ ] **Pre-M2 Infrastructure Prerequisite (Blocked in M0):** Install `pnpm` and `supabase` CLI locally, then inspect remote Supabase project `kixofatnvkympeijukpf` (existing tables, migrations, RLS policies, Auth providers) before writing M2 migrations.

---

## M1 — Windows Screenshot Prototype

### Deliverables
- [x] Create `apps/desktop/SnapCord.sln`, `SnapCord.Core`, `SnapCord.Desktop` (`net8.0-windows`), and `SnapCord.Core.Tests`
- [x] Build main desktop window (Overview, Screenshot, Discord Connection, Settings, About)
- [x] Implement dimmed screen-covering selection overlay (`SelectionOverlayWindow`) with drag-to-select, move, and 8-point resize handles
- [x] Support `Escape` (cancel) and `Enter` (confirm)
- [x] Implement physical-pixel coordinate mapping (`CoordinateConverter`) with Per-Monitor V2 DPI awareness (`app.manifest`)
- [x] Evaluate and implement native Windows capture engine (`GdiScreenCaptureService` behind `IScreenCaptureService`, ADR-006)
- [x] Implement screenshot preview, local Test Capture, Full Primary Monitor capture, Save Selection, and Clear Selection
- [x] Add 26 xUnit tests covering DPI scaling, multi-monitor negative offsets, 8-handle resize, boundary clamping, storage, and real Windows PNG capture dimensions
- [x] Verify Release build (0 warnings, 0 errors), all 26 tests passing, and WPF launch smoke test

---

## M2 — Website and Discord Account Authentication

### Deliverables
- [x] Author additive `profiles` + RLS migration (`supabase/migrations/20261217000001_create_profiles.sql`)
- [x] Scaffold React + TypeScript + Vite + Tailwind CSS app in `apps/web`
- [x] Implement Supabase Auth Discord OAuth2 PKCE flow, immutable Discord User ID extraction, and profile sync
- [x] Build Landing page, Download page, OAuth callback handler, and Dashboard (Account, Device, Discord Integration, Screenshot Settings, Download cards) with loading/error/empty states and zero fabricated live statuses
- [x] Add Vitest unit & component tests for immutable Discord ID extraction and pages
- [x] Document Discord Developer Portal & Supabase Auth callback configuration in `docs/DATABASE.md`
- [ ] **Pending user credentials / CLI:** Inspect remote Supabase project `kixofatnvkympeijukpf`, push `20261217000001_create_profiles.sql`, configure Discord OAuth Client ID/Secret in Supabase Dashboard, and run live end-to-end Discord login test

---

## M3 — Device Pairing and Backend Connection

### Deliverables
- [x] Install official Supabase CLI (`v3.6.0`) as workspace devDependency (`corepack pnpm exec supabase`)
- [x] Author additive migration for `devices` and `device_pairing_codes` with strict RLS and column-level hash protection (`supabase/migrations/20261217000002_create_devices_and_pairing.sql`)
- [x] Build Fastify REST API + `ws` authenticated desktop WebSocket hub in `apps/server` (pairing code generation, single-use redemption, device listing, instant revocation, token rotation, 20s heartbeat + timeout sweep)
- [x] Implement Windows DPAPI (`DataProtectionScope.CurrentUser`) credential storage (`DpapiCredentialStore`) and outbound `ClientWebSocket` heartbeat/reconnect client (`BackendClientService`) in `apps/desktop`
- [x] Wire live pairing code generation, device listing, and device unlinking in `apps/web` Dashboard
- [x] Verify with automated Fastify + WebSocket integration tests, Windows DPAPI encryption tests, and full monorepo builds
- [ ] **Pending user Supabase account switch:** Re-authenticate Supabase CLI (`corepack pnpm exec supabase login`) with the account owning `kixofatnvkympeijukpf` (current CLI session only sees `RecoverEase` / `kwsezszstdagzllbyjuk`), then inspect and push M2 + M3 migrations

---

## M4 — Discord Bot and Commands

### Deliverables
- [x] Verify remote Supabase project `kixofatnvkympeijukpf` is dedicated and empty, and apply M2, M3, and M4 additive migrations (`supabase db push --remote`)
- [x] Author `discord_guilds` and `discord_channels` migration with strict RLS (`supabase/migrations/20261217000003_create_discord_guilds_and_channels.sql`)
- [x] Integrate centralized official Discord.js v14 bot (`DiscordBotService`, minimal `GatewayIntentBits.Guilds` intent) into `apps/server`
- [x] Register `/screenshot` and `/status` slash commands via Discord REST API (no user-supplied bot tokens)
- [x] Enforce immutable Discord User ID lookup, authorized guild/channel verification, paired device & live WSS check, local consent check, saved region check, and per-user/per-device sliding-window rate limits
- [x] Wire guild/channel authorization REST endpoints (`GET/PUT/DELETE /api/v1/discord/guilds`) and Dashboard UI (`apps/web`)
- [x] Verify with automated Vitest tests covering all `/screenshot` and `/status` authorization, error, and rate-limit paths

---

## M5 — Complete Screenshot Integration

### Deliverables
- [x] Author and apply `screenshot_requests` metadata-only migration with RLS (`supabase/migrations/20261217000004_create_screenshot_requests.sql`)
- [x] Build `CaptureCoordinator` and `pngValidator` (`apps/server/src/capture/`) enforcing single-use request IDs, device ownership, PNG magic-byte/dimension/8 MiB size validation, duplicate/replay rejection, and bounded timeouts
- [x] Wire WSS `capture.request` / `capture.started` / `capture.failed` and authenticated `POST /api/v1/captures/:requestId/upload` into `DeviceHub` and Fastify
- [x] Connect `DiscordCommandHandler` -> `CaptureCoordinator` -> ephemeral Discord PNG attachment delivery with immediate buffer release
- [x] Implement on-demand capture, strict local `Allow Remote Screenshots` gate, and authenticated HTTPS PNG upload in `apps/desktop` (`BackendClientService` + `MainWindow`)
- [x] Verify end-to-end flow, cross-device spoofing rejection, invalid PNG rejection, duplicate upload rejection, and `PERMISSION_DISABLED` path via automated Vitest integration tests

---

## M6 — Hardening, Testing, Packaging, and Release

### Deliverables
- [x] Multi-monitor display selector (`TargetMonitorComboBox`) + live `SystemEvents.DisplaySettingsChanged` listener for monitor disconnects and resolution changes
- [x] Windows system tray integration (`TrayIconService`) with `Open SnapCord`, 1-click `Allow Remote Screenshots` toggle, and explicit `Exit SnapCord`, plus minimize-to-tray on close
- [x] Per-user Start with Windows registry toggle (`StartupService`, `HKCU\...\Run`, `--minimized` launch support)
- [x] Reproducible Windows x64 publish script (`apps/desktop/packaging/publish-win-x64.ps1`) and Inno Setup 6 installer script (`apps/desktop/packaging/SnapCord.iss`)
- [x] Version bumped to `1.0.0` across monorepo, desktop app, and web download page
- [x] Full regression verification across `apps/server`, `apps/web`, `packages/contracts`, `apps/desktop`, and Windows x64 `dotnet publish`
