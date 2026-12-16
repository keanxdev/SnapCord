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

- **Status:** Superseded by **ADR-007**
- **Context:** Reference tools required users to create their own Discord bots and paste bot tokens into plaintext desktop config files—poor UX and high credential risk.
- **Original Decision:** Operate ONE centralized official Discord bot on a persistent Node.js server with a Discord Gateway connection and desktop WebSockets.
- **Why Superseded:** Replaced by **ADR-007** to eliminate persistent backend hosting requirements (e.g., Railway/paid VMs) in favor of Vercel Functions, Discord HTTP Interactions, and authenticated desktop HTTPS polling. The core principle of **one centralized official Discord bot with zero user-supplied bot tokens** remains unchanged.

---

## ADR-003: Supabase Auth (Discord OAuth2) + PostgreSQL with RLS

- **Status:** Accepted (M0, extended in ADR-008)
- **Context:** SnapCord needs Discord OAuth2 sign-in, immutable Discord User ID storage, and strict per-user isolation for paired devices and authorized guilds/channels.
- **Decision:** Use the existing Supabase project `kixofatnvkympeijukpf` for Auth (Discord OAuth2), PostgreSQL with Row Level Security (including the authoritative `screenshot_requests` queue), and private Storage for temporary screenshot uploads. Keep the service-role key exclusively in server-side Vercel Functions environment variables.

---

## ADR-004: Ephemeral Screenshot Delivery via Authenticated HTTPS Upload

- **Status:** Superseded by **ADR-008**
- **Context:** Storing screenshots in PostgreSQL violates privacy goals, and serverless functions have payload/execution constraints.
- **Original Decision:** Dispatch capture commands over a desktop WebSocket and upload PNG bytes directly to a persistent backend process.
- **Why Superseded:** Replaced by **ADR-008**, which uses authenticated HTTPS polling plus short-lived signed uploads to a **private Supabase Storage bucket** (`temporary-screenshots`) with immediate post-delivery cleanup.

---

## ADR-005: Monorepo Layout (pnpm Workspaces + .NET Solution)

- **Status:** Accepted (M0)
- **Context:** Website, serverless API, and shared TypeScript contracts benefit from shared types, while the WPF client uses standard `.NET` tooling.
- **Decision:** Use `pnpm` workspaces for JS/TS packages (`apps/web`, serverless API / `apps/server`, and `packages/contracts`), and keep `apps/desktop` in the same Git repository managed by its own `.sln`/`.csproj`.

---

## ADR-006: Win32 GDI `BitBlt` Capture Engine Behind `IScreenCaptureService` (M1)

- **Status:** Accepted (M1)
- **Context:** M1 requires deterministic, overlay-free physical-pixel capture of any selected rectangle on Windows, encoded to PNG with exact dimensions, zero external capture drivers, and zero game injection or window hooking.
- **Decision:** Implement `GdiScreenCaptureService` using Win32 GDI (`GetDC(IntPtr.Zero)` + `CreateCompatibleDC` + `CreateCompatibleBitmap` + `BitBlt(SRCCOPY)` + WPF `PngBitmapEncoder`) behind the `IScreenCaptureService` interface.
- **Alternatives Considered:**
  - *`Windows.Graphics.Capture` (WGC):* Session-based WinRT API; requires WinRT projection packages and displays a yellow capture border on older Windows 10/11 builds unless borderless flags are allowed. Better suited for continuous video capture than one-shot region snapshots.
  - *DXGI Desktop Duplication:* Requires managing D3D11 devices, staging textures, and `DXGI_ERROR_ACCESS_LOST` recovery. Higher complexity for single-frame snapshots.
- **Known Limitations:**
  - Exclusive fullscreen Direct3D/Vulkan surfaces or DRM-protected windows may capture as black frames (standard Windows desktop capture behavior without hooks/injection).
  - HDR tone-mapping may appear washed out on HDR-enabled displays under GDI capture.
  - Because the capture engine is abstracted behind `IScreenCaptureService`, a DXGI/WGC fallback can be added without changing UI or API contracts.

---

## ADR-007: Serverless Vercel Functions + Discord HTTP Interactions + Desktop HTTPS Polling

- **Status:** Accepted (Supersedes ADR-002)
- **Context:** Requiring a permanently running Node.js server (e.g., Railway or another paid VM host) adds cost and operational overhead that is unnecessary for on-demand screenshot capture.
- **Decision:**
  1. Host the React website and stateless serverless API together on **Vercel** using **Vercel Functions** (`/api/discord/interactions` and `/api/v1/*`).
  2. Use **Discord's HTTP Interactions Endpoint** (`POST /api/discord/interactions`) with Ed25519 signature verification (`X-Signature-Ed25519` / `X-Signature-Timestamp` + `DISCORD_PUBLIC_KEY`), `PING`/`PONG` handling, immediate deferred ephemeral responses, and **Discord REST API** interaction follow-ups. Register slash commands via Discord REST API. Do not run a permanent `discord.js` Gateway client.
  3. Replace mandatory desktop WebSockets with **authenticated outbound HTTPS polling** (~3–5 seconds while idle, with bounded exponential backoff on network errors) backed by Supabase PostgreSQL (`screenshot_requests`) as the authoritative request queue.
  4. Optionally evaluate Supabase Realtime in the future for faster push notifications, without making it a prerequisite for v1.0.
- **Consequences:**
  - Zero persistent backend server infrastructure required (no Railway, no long-lived WebSocket hub).
  - The Discord bot processes slash commands without a permanent Gateway connection or live bot presence indicator.
  - Screenshot delivery latency includes the desktop poll interval (~3–5 seconds), well within Discord's 15-minute deferred interaction follow-up window.

---

## ADR-008: Temporary Private Supabase Storage Bucket for Ephemeral PNG Delivery

- **Status:** Accepted (Supersedes ADR-004)
- **Context:** In a stateless serverless architecture on Vercel, direct binary uploads through serverless functions are constrained by request body limits and cold-start coupling, while storing binary image bytes in PostgreSQL or public storage violates SnapCord's privacy guarantees.
- **Decision:**
  1. Use a private Supabase Storage bucket (`temporary-screenshots`, `public = false`, `8 MiB` max, `image/png` only).
  2. When the desktop claims a pending request and captures the region, it calls `POST /api/v1/captures/:requestId/upload-url`; Vercel verifies device/request ownership and returns a short-lived signed upload URL scoped to `<user_id>/<request_id>.png`.
  3. Desktop uploads the PNG directly to private Storage, then calls `POST /api/v1/captures/:requestId/complete`.
  4. Vercel retrieves the object via the service role, validates PNG magic bytes, dimensions (`16x16` to `7680x4320`), and size (`<= 8 MiB`), sends it as an ephemeral Discord REST attachment, and **immediately deletes** the Storage object and clears the interaction token.
- **Consequences:** Zero public image URLs, zero binary data in PostgreSQL, zero cross-account access, and immediate post-delivery cleanup.
