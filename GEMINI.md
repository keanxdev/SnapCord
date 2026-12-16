# GEMINI.md — SnapCord Project Instructions

This file is the persistent instruction set for all engineering sessions on **SnapCord**.

## 1. Product Identity & Hard Scope Boundaries

SnapCord is a **screenshot-only** Windows desktop utility with official Discord remote screenshot integration.

### Always in scope
- Interactive Windows screen-region selection and PNG capture.
- User-controlled remote screenshot consent (`Allow Remote Screenshots`, default **OFF**).
- Website with Discord OAuth2 sign-in (Supabase Auth), dashboard, device pairing, and authorized Discord guild/channel management.
- Stateless Vercel Functions serverless API hosting REST endpoints, Discord HTTP Interactions (`POST /api/discord/interactions` with Ed25519 verification and REST follow-ups for `/screenshot`, `/status`), authenticated desktop HTTPS polling, and short-lived private Supabase Storage upload authorization.

### Strictly forbidden (reject immediately if proposed)
- Macro recording or playback.
- Keyboard or mouse automation / simulated input / auto-clicking / auto-typing.
- Game automation, Roblox automation, game hooks, game memory reading, OCR, or game detection.
- Remote desktop control, arbitrary shell/command execution, remote file management, or remote process execution.
- Copying proprietary code, extracting/executing encrypted payloads, or redistributing components from any reference application.

## 2. Official Infrastructure & Accounts

- **GitHub Repository:** `keanxdev/SnapCord` (`https://github.com/keanxdev/SnapCord`), authenticated as `KeanCaballero`.
- **Supabase Project:** `SnapCord`, project ref `kixofatnvkympeijukpf`, URL `https://kixofatnvkympeijukpf.supabase.co`.
  - Never create a replacement repository or Supabase project without explicit authorization.
  - Never run `supabase db reset` against the remote Supabase project.
  - Always inspect existing remote tables/policies before applying the first migration; use additive migrations only.
- **Website & Serverless API Host:** Vercel (hosts `apps/web` and Vercel Functions for `/api/discord/interactions` and `/api/v1/*`). Do **not** require Railway or any paid persistent backend host, do **not** run a persistent Node.js server process, and do **not** require permanent WebSockets or a Discord Gateway connection.
- **Installer Distribution:** GitHub Releases (`keanxdev/SnapCord`).

## 3. Approved Technology Stack

- **Website & Serverless API (`apps/web` + Vercel Functions):** React, TypeScript, Vite, Tailwind CSS, Supabase Auth, stateless Vercel Functions (`/api/discord/interactions`, `/api/v1/*`), Ed25519 signature verification, Discord REST API, server-side Supabase client (PostgreSQL + private Storage).
- **Desktop (`apps/desktop`):** C#, WPF, `.NET 8` (`net8.0-windows` LTS), native Windows capture APIs, Windows DPAPI, system tray, authenticated outbound HTTPS polling (3–5 s idle with bounded exponential backoff). No Electron. No AutoHotkey. No mandatory persistent WebSocket connection.
- **Legacy Backend (`apps/server`):** Being migrated to stateless Vercel Functions + Discord HTTP Interactions + desktop HTTPS polling (see ADR-007 & ADR-008).
- **Contracts (`packages/contracts`):** Shared TypeScript interfaces and protocol constants.
- **Package Manager:** `pnpm` workspaces for JS/TS; `.sln`/`.csproj` for .NET.

## 4. Security & Privacy Invariants

1. **Secrets separation:**
   - Discord bot token, Discord application public key (`DISCORD_PUBLIC_KEY`), and Supabase service-role key exist **only** in server-side Vercel Functions environment variables.
   - Never expose privileged keys in `apps/web` bundles or `apps/desktop` binaries/config files.
   - Never commit `.env` files or real credentials; maintain `.env.example` with placeholders only.
   - Never log tokens, pairing codes, or secrets.
2. **Desktop credentials:** Store device tokens locally using **Windows DPAPI** (`ProtectedData.Protect` with `DataProtectionScope.CurrentUser`). Never plaintext `.ini`/`.json`.
3. **Immutable identity:** Always identify Discord users by their immutable **Discord User ID**, never by username/display name.
4. **Consent first:** Remote screenshots default to **OFF** on the desktop client. When OFF, reject requests with `PERMISSION_DISABLED` without capturing.
5. **Ephemeral screenshots:** Never store screenshot bytes in PostgreSQL or expose permanent public image URLs. Upload temporary PNGs only to a **private** Supabase Storage bucket (`temporary-screenshots`) via short-lived signed upload URLs, and delete them immediately after Discord REST attachment delivery.
6. **Zero cross-account access:** Enforce PostgreSQL Row Level Security (RLS) and server-side ownership checks on every device, guild/channel, and screenshot request.

## 5. Development Workflow & Milestone Discipline

- Follow milestones strictly in order (`M0` -> `M1` -> `M2` -> `M3` -> `M4` -> `M5` -> `M6`). Execute only the milestone explicitly requested in the current session.
- Before editing: read `GEMINI.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, and relevant docs/code.
- Keep diffs focused and surgical. Use strict TypeScript and C# nullable reference types.
- Never claim code works because it compiles: run builds, tests, and realistic verification before claiming completion.
- Never fabricate live statuses, fake demo data, or placeholder functionality presented as complete.
- Update `docs/ROADMAP.md` and affected docs at the end of every milestone.

## 6. Git Branch & PR Rules

- Use milestone feature branches:
  - `feat/m0-project-foundation`
  - `feat/m1-screenshot-prototype`
  - `feat/m2-website-auth`
  - `feat/m3-device-pairing`
  - `feat/m4-discord-bot`
  - `feat/m5-screenshot-integration`
  - `feat/m6-release-hardening`
- Authorized routine operations: branch creation, commits of completed/verified work, pushing feature branches, creating PRs targeting `main`, and merging verified PRs when checks pass.
- Require explicit user confirmation before: force pushing, rewriting shared history, deleting unmerged remote branches, deleting/replacing repos, or deploying to production.
