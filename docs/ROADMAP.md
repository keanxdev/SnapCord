# SnapCord Development Roadmap

Milestones are executed strictly in order (`M0` through `M6`). Each milestone uses a dedicated feature branch merged into `main` via pull request after verification.

## Milestone Status Overview

| Milestone | Branch | Status | Target Focus |
|---|---|---|---|
| **M0** — Project Foundation and Engineering Setup | `feat/m0-project-foundation` | Completed | Environment audit, monorepo, contracts, docs, GitHub/Supabase verification |
| **M1** — Windows Screenshot Prototype | `feat/m1-screenshot-prototype` | Completed | Native WPF app, selection overlay, physical-pixel capture, PNG preview |
| **M2** — Website and Discord Account Authentication | `feat/m2-website-auth` | Completed (Migration applied remotely) | React website, Supabase Discord OAuth2, `profiles` migration + RLS, dashboard |
| **M3** — Device Pairing and Backend Connection | `feat/m3-device-pairing` | Completed (Migration applied remotely) | Pairing codes, DPAPI storage, initial REST/heartbeat/revocation |
| **M4** — Discord Bot and Commands | `feat/m4-discord-bot` | Completed (Migration applied remotely) | Centralized official bot logic, `/screenshot` & `/status`, guild/channel auth, rate limits |
| **M5** — Complete Screenshot Integration | `feat/m5-screenshot-integration` | Completed (Migration applied remotely) | End-to-end Discord -> Backend -> Desktop -> PNG validation -> Discord attachment |
| **M6** — Hardening, Serverless Migration, Packaging, and Release | `feat/m6-release-hardening` | Completed (Migration applied remotely) | Vercel Functions + Discord HTTP Interactions + desktop HTTPS polling + private Supabase Storage migration, multi-monitor & mixed-DPI, tray polish, security audit, Windows installer, v1.0 |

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
- [ ] **Pending production setup:** Configure Discord OAuth Client ID/Secret in Supabase Dashboard and run live end-to-end Discord login test on Vercel

---

## M3 — Device Pairing and Backend Connection

### Deliverables
- [x] Install official Supabase CLI (`v3.6.0`) as workspace devDependency (`corepack pnpm exec supabase`)
- [x] Author additive migration for `devices` and `device_pairing_codes` with strict RLS and column-level hash protection (`supabase/migrations/20261217000002_create_devices_and_pairing.sql`)
- [x] Build initial pairing code generation, single-use redemption, device listing, instant revocation, token rotation, and heartbeat tracking
- [x] Implement Windows DPAPI (`DataProtectionScope.CurrentUser`) credential storage (`DpapiCredentialStore`) in `apps/desktop`
- [x] Wire live pairing code generation, device listing, and device unlinking in `apps/web` Dashboard
- [x] Verify with automated integration tests, Windows DPAPI encryption tests, and full monorepo builds
- *(Note: The initial M3 desktop WebSocket transport is superseded by authenticated HTTPS polling in M6 per ADR-007.)*

---

## M4 — Discord Bot and Commands

### Deliverables
- [x] Verify remote Supabase project `kixofatnvkympeijukpf` is dedicated and empty, and apply M2, M3, and M4 additive migrations (`supabase db push --remote`)
- [x] Author `discord_guilds` and `discord_channels` migration with strict RLS (`supabase/migrations/20261217000003_create_discord_guilds_and_channels.sql`)
- [x] Implement `/screenshot` and `/status` command handlers, immutable Discord User ID lookup, authorized guild/channel verification, paired device check, local consent check, saved region check, and per-user/per-device sliding-window rate limits
- [x] Wire guild/channel authorization REST endpoints (`GET/PUT/DELETE /api/v1/discord/guilds`) and Dashboard UI (`apps/web`)
- [x] Verify with automated Vitest tests covering all `/screenshot` and `/status` authorization, error, and rate-limit paths
- *(Note: The initial M4 Discord.js Gateway transport is superseded by Discord HTTP Interactions + Ed25519 + REST follow-ups in M6 per ADR-007.)*

---

## M5 — Complete Screenshot Integration

### Deliverables
- [x] Author and apply `screenshot_requests` metadata-only migration with RLS (`supabase/migrations/20261217000004_create_screenshot_requests.sql`)
- [x] Build capture coordination & PNG magic-byte/dimension/8 MiB validation enforcing single-use request IDs, device ownership, duplicate/replay rejection, and bounded timeouts
- [x] Implement on-demand capture and strict local `Allow Remote Screenshots` gate in `apps/desktop`
- [x] Verify end-to-end flow, cross-device spoofing rejection, invalid PNG rejection, duplicate upload rejection, and `PERMISSION_DISABLED` path via automated Vitest integration tests
- *(Note: Direct backend PNG upload is superseded by short-lived signed uploads to private Supabase Storage with immediate post-delivery deletion in M6 per ADR-008.)*

---

## M6 — Hardening, Serverless Migration, Testing, Packaging, and Release

> **Architecture Update (ADR-007 & ADR-008):** Before v1.0 deployment, SnapCord transitions from the M3–M5 persistent Node.js / WebSocket / Discord Gateway prototype to a **serverless Vercel Functions + Discord HTTP Interactions + authenticated desktop HTTPS polling + private Supabase Storage** architecture (zero Railway / persistent backend host requirement).

### Deliverables
- [x] Document revised serverless deployment & communication architecture across `docs/`, `README.md`, `GEMINI.md`, and `packages/contracts` (ADR-007 & ADR-008)
- [x] Apply additive Supabase migration (`20261217000005_serverless_polling_and_storage.sql`): add `screenshot_requests` serverless follow-up & temporary storage metadata (`interaction_token` revoked from client roles, `storage_object_path`, `claimed_at`), polling index, and provision private `temporary-screenshots` Storage bucket (`public = false`, `8 MiB`, `image/png`)
- [x] Implement stateless Vercel Functions API (`apps/web/api/discord/interactions.ts` with Ed25519 verification + `PING`/`PONG` + deferred ephemeral ACK + Discord REST follow-ups, plus `apps/web/api/v1/[...path].ts` pairing, devices, guilds, polling, heartbeat, signed upload URL, completion, and failure endpoints) and Discord REST slash command registration script (`apps/web/scripts/register-discord-commands.mjs`)
- [x] Replace desktop WebSocket client in `apps/desktop` with authenticated HTTPS polling (~3–5 s idle, bounded exponential backoff), short-lived signed Storage PNG upload, and `/complete` / `/fail` notifications
- [x] Remove mandatory persistent WebSocket server/client and Discord Gateway client requirements
- [x] Multi-monitor & mixed-DPI verification, monitor disconnect / resolution change handling
- [x] System tray integration (`TrayIconService`), startup option (`StartupService`), network reconnect resilience
- [x] Full security & RLS audit (Ed25519 verification, DPAPI, private Storage isolation, immediate object cleanup, zero leaked secrets)
- [x] Windows installer packaging (`apps/desktop/packaging/`), `v1.0.0` versioning, update strategy, Vercel deployment config (`apps/web/vercel.json`), and v1.0 release readiness
