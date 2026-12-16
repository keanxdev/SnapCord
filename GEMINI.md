# GEMINI.md — SnapCord Project Instructions

This file is the persistent instruction set for all engineering sessions on **SnapCord**.

## 1. Product Identity & Hard Scope Boundaries

SnapCord is a **screenshot-only** Windows desktop utility with official Discord remote screenshot integration.

### Always in scope
- Interactive Windows screen-region selection and PNG capture.
- User-controlled remote screenshot consent (`Allow Remote Screenshots`, default **OFF**).
- Website with Discord OAuth2 sign-in (Supabase Auth), dashboard, device pairing, and authorized Discord guild/channel management.
- Persistent Node.js backend hosting REST API, authenticated outbound desktop WSS connections, and ONE centralized official Discord bot (`/screenshot`, `/status`).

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
- **Website Host:** Vercel (do not put the Discord bot or desktop WebSocket hub in serverless functions).
- **Backend Host:** Persistent Node.js host supporting WebSockets and Discord Gateway.

## 3. Approved Technology Stack

- **Website (`apps/web`):** React, TypeScript, Vite, Tailwind CSS, Supabase Auth.
- **Desktop (`apps/desktop`):** C#, WPF, `.NET 8` (`net8.0-windows` LTS), native Windows capture APIs, Windows DPAPI, system tray. No Electron. No AutoHotkey.
- **Backend (`apps/server`):** Node.js, TypeScript, Fastify, `ws`, Discord.js, server-side Supabase client.
- **Contracts (`packages/contracts`):** Shared TypeScript interfaces and protocol constants.
- **Package Manager:** `pnpm` workspaces for JS/TS; `.sln`/`.csproj` for .NET.

## 4. Security & Privacy Invariants

1. **Secrets separation:**
   - Discord bot token and Supabase service-role key exist **only** in `apps/server` environment variables.
   - Never expose privileged keys in `apps/web` bundles or `apps/desktop` binaries/config files.
   - Never commit `.env` files or real credentials; maintain `.env.example` with placeholders only.
   - Never log tokens, pairing codes, or secrets.
2. **Desktop credentials:** Store device tokens locally using **Windows DPAPI** (`ProtectedData.Protect` with `DataProtectionScope.CurrentUser`). Never plaintext `.ini`/`.json`.
3. **Immutable identity:** Always identify Discord users by their immutable **Discord User ID**, never by username/display name.
4. **Consent first:** Remote screenshots default to **OFF** on the desktop client. When OFF, reject requests with `PERMISSION_DISABLED` without capturing.
5. **Ephemeral screenshots:** Never store screenshot bytes in PostgreSQL or retain them permanently on disk/server by default. Discard temporary buffers immediately after Discord attachment delivery.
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
