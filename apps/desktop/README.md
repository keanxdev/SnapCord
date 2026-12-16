# SnapCord Desktop (`apps/desktop`)

Native Windows screenshot-only utility built with C# and WPF.

- **Stack:** C#, WPF, `.NET 8` (`net8.0-windows` LTS, compiled with installed `.NET SDK 9.0.201`), native Windows capture APIs, Windows DPAPI, system tray integration
- **Project management:** Managed via its own `.sln` and `.csproj` files (outside pnpm workspaces)
- **Milestones:**
  - **M1:** Native WPF shell, interactive screen-covering region selection overlay, physical-pixel coordinate mapping, capture engine, PNG preview, local region persistence
  - **M3:** Pairing code entry, DPAPI credential storage, outbound WSS client, heartbeat, reconnection
  - **M5:** Remote screenshot permission gate, on-demand capture, authenticated HTTPS PNG upload
  - **M6:** Multi-monitor & mixed-DPI hardening, system tray polish, installer packaging

## Strict Scope Boundary

This application is a **screenshot-only** utility. It MUST NEVER include macro recording/playback, input simulation, game hooks, memory reading, OCR, or arbitrary remote command execution.
