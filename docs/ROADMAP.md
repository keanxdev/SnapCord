# SnapCord Development Roadmap

Milestones are executed strictly in order (`M0` through `M6`). Each milestone uses a dedicated feature branch merged into `main` via pull request after verification.

## Milestone Status Overview

| Milestone | Branch | Status | Target Focus |
|---|---|---|---|
| **M0** — Project Foundation and Engineering Setup | `feat/m0-project-foundation` | Completed (Supabase CLI / pnpm install pending before M2) | Environment audit, monorepo, contracts, docs, GitHub/Supabase verification |
| **M1** — Windows Screenshot Prototype | `feat/m1-screenshot-prototype` | Not Started | Native WPF app, selection overlay, physical-pixel capture, PNG preview |
| **M2** — Website and Discord Account Authentication | `feat/m2-website-auth` | Not Started | React website, Supabase Discord OAuth2, `profiles` migration + RLS, dashboard |
| **M3** — Device Pairing and Backend Connection | `feat/m3-device-pairing` | Not Started | Pairing codes, DPAPI storage, Fastify API, WSS hub, heartbeat, revocation |
| **M4** — Discord Bot and Commands | `feat/m4-discord-bot` | Not Started | Centralized Discord.js bot, `/screenshot` & `/status`, guild/channel auth, rate limits |
| **M5** — Complete Screenshot Integration | `feat/m5-screenshot-integration` | Not Started | End-to-end Discord -> Backend -> Desktop -> PNG upload -> Discord attachment |
| **M6** — Hardening, Testing, Packaging, and Release | `feat/m6-release-hardening` | Not Started | Multi-monitor & mixed-DPI, tray polish, security audit, Windows installer, v1.0 |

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

## M1 — Windows Screenshot Prototype (Next Milestone)

### Planned Deliverables
- Create `apps/desktop/SnapCord.sln` and WPF project (`net8.0-windows`)
- Build main desktop window (Overview, Screenshot, Discord Connection, Settings, About shells)
- Implement dimmed screen-covering selection overlay with drag-to-select, move, and 8-point resize handles
- Support `Escape` (cancel) and `Enter` (confirm)
- Implement physical-pixel coordinate mapping (Per-Monitor V2 DPI awareness)
- Evaluate and implement Windows capture engine (overlay-free capture, PNG output)
- Implement screenshot preview, local Test Capture, Save Selection, and Clear Selection
- Add unit tests for coordinate math, clamping, and region persistence
- Verify visually on Windows with varying rectangle sizes and screen boundaries

---

## M2 — Website and Discord Account Authentication

### Planned Deliverables
- Complete remote Supabase project inspection (`kixofatnvkympeijukpf`)
- Author initial additive migration (`profiles` + RLS)
- Scaffold React + TypeScript + Vite + Tailwind CSS app in `apps/web`
- Build landing page, Discord OAuth2 sign-in/out via Supabase Auth, and dashboard (Account, Device, Discord Integration, Screenshot Settings, Download cards)

---

## M3 — Device Pairing and Backend Connection

### Planned Deliverables
- Scaffold Fastify + `ws` backend in `apps/server`
- Author migrations for `devices` and `device_pairing_codes` with RLS
- Implement single-use expiring pairing code generation and redemption
- Store desktop device token via Windows DPAPI and maintain authenticated outbound WSS with 20s heartbeat and reconnect backoff
- Wire live online/offline status and device revocation in dashboard

---

## M4 — Discord Bot and Commands

### Planned Deliverables
- Author migrations for `discord_guilds` and `discord_channels`
- Integrate Discord.js into `apps/server` (centralized official bot)
- Register `/screenshot` and `/status` slash commands
- Enforce Discord User ID verification, authorized guild/channel checks, device liveness, consent check, request timeout, and per-user/per-device rate limits

---

## M5 — Complete Screenshot Integration

### Planned Deliverables
- Author migration for `screenshot_requests`
- Connect `/screenshot` -> backend request ledger -> desktop WSS `capture.request`
- Enforce local `Allow Remote Screenshots` gate on desktop
- Upload PNG over authenticated HTTPS, validate request ID / MIME / dimensions / size, deliver ephemeral Discord attachment, and discard temporary bytes

---

## M6 — Hardening, Testing, Packaging, and Release

### Planned Deliverables
- Multi-monitor & mixed-DPI verification, monitor disconnect / resolution change handling
- System tray integration, startup option, network reconnect resilience
- Full security & RLS audit
- Windows installer packaging, versioning, update strategy, and v1.0 release notes
