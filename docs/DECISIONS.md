# SnapCord Architecture Decision Records (ADRs)

This document records significant technical decisions, alternatives considered, rationale, and known trade-offs.

---

## ADR-001: Native C# WPF (.NET 8 LTS) for the Windows Desktop Client

- **Status:** Accepted (M0)
- **Context:** SnapCord needs a lightweight, reliable Windows utility with a responsive dimmed-screen selection overlay, Per-Monitor V2 DPI handling, native screen capture, system tray integration, and Windows DPAPI credential storage.
- **Decision:** Build `apps/desktop` using C# and WPF targeting `net8.0-windows` (LTS), compiled with the installed `.NET SDK 9.0.201` (verified `Microsoft.WindowsDesktop.App 8.0.14` runtime present locally).
- **Alternatives Considered:**
  - *Electron:* Rejected due to high memory/disk footprint and extra native bridging needed for DPAPI and screen capture.
  - *AutoHotkey:* Rejected; no obligation to match reference implementation language, and C#/WPF provides stronger typing, testability, and native Windows API ergonomics.
- **Consequences:** Requires Windows for building/running `apps/desktop`, managed via its own `.sln`/`.csproj` outside pnpm workspaces.

---

## ADR-002: Centralized Official Discord Bot on a Persistent Backend

- **Status:** Accepted (M0)
- **Context:** Reference tools required users to create their own Discord bots and paste bot tokens into plaintext desktop config files—poor UX and high credential risk.
- **Decision:** Operate ONE centralized official Discord bot inside `apps/server` (Node.js + TypeScript + Fastify + `ws` + Discord.js) deployed on persistent infrastructure. Desktop clients connect outbound via authenticated WSS.
- **Alternatives Considered:**
  - *User-supplied bot tokens in desktop app:* Rejected for security and UX reasons.
  - *Serverless HTTP-only Discord interactions:* Rejected because `apps/server` must also maintain persistent outbound WSS connections from desktop clients.
- **Consequences:** Backend must be hosted on a persistent container/VM host (not Vercel serverless functions). Users never handle bot tokens.

---

## ADR-003: Supabase Auth (Discord OAuth2) + PostgreSQL with RLS

- **Status:** Accepted (M0)
- **Context:** SnapCord needs Discord OAuth2 sign-in, immutable Discord User ID storage, and strict per-user isolation for paired devices and authorized guilds/channels.
- **Decision:** Use the existing Supabase project `kixofatnvkympeijukpf` for Auth (Discord OAuth2) and PostgreSQL with Row Level Security. Keep the service-role key exclusively on `apps/server`.
- **Known Limitation (M0):** Remote Supabase inspection is deferred until `supabase` CLI is installed and authenticated locally (see `docs/DATABASE.md`). Table naming (`profiles` vs `snapcord_profiles`) will be finalized right after inspecting the remote project before M2 migrations.

---

## ADR-004: Ephemeral Screenshot Delivery via Authenticated HTTPS Upload

- **Status:** Accepted (M0)
- **Context:** Sending large binary PNGs over WebSocket frames complicates backpressure, validation, and size enforcement; storing screenshots in PostgreSQL violates privacy goals.
- **Decision:** Dispatch capture commands over WSS (`capture.request`), upload PNG bytes from desktop to `apps/server` over authenticated HTTPS (`POST /api/v1/captures/:requestId/upload`), validate MIME/size/requestId, forward as an ephemeral Discord attachment, and discard the bytes immediately.
- **Consequences:** Clean separation between control plane (WSS) and media upload (HTTPS), zero permanent screenshot retention by default.

---

## ADR-005: Monorepo Layout (pnpm Workspaces + .NET Solution)

- **Status:** Accepted (M0)
- **Context:** Website, backend, and shared TypeScript contracts benefit from shared types, while the WPF client uses standard `.NET` tooling.
- **Decision:** Use `pnpm` workspaces for `apps/web`, `apps/server`, and `packages/contracts`, and keep `apps/desktop` in the same Git repository managed by its own `.sln`/`.csproj`.
- **Known Limitation (M0):** `pnpm` is not yet installed in the local shell (`corepack` is present via Node.js v24.14.0). Users/devs need to enable `corepack` or install `pnpm` before running workspace commands.
