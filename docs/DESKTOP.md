# SnapCord Windows Desktop Application (`apps/desktop`)

## 1. Technology & Target Framework

- **Language & UI Framework:** C# + WPF (native Windows desktop utility; no Electron, no AutoHotkey).
- **Target Framework:** `net8.0-windows` (.NET 8 LTS, supported by installed `.NET SDK 9.0.201` and `Microsoft.WindowsDesktop.App 8.0.14`).
- **DPI Awareness:** Per-Monitor V2 (`<dpiAwareness>PerMonitorV2</dpiAwareness>` via application manifest).
- **Credential Storage:** Windows DPAPI (`System.Security.Cryptography.ProtectedData`, `DataProtectionScope.CurrentUser`) for the paired device token.
- **Background Operation:** System tray icon with explicit menu for opening the window, toggling `Allow Remote Screenshots`, disconnecting, and exiting.

## 2. Application Layout

1. **Overview:** Device name, account status, backend HTTPS polling/connection status, Discord integration status, last successful check-in, and remote screenshot permission status.
2. **Screenshot:** `Select Screenshot Area` button, selected monitor info, physical-pixel coordinates (`x`, `y`, `width`, `height`), live PNG preview, `Test Capture`, `Save Selection`, and `Clear Selection`.
3. **Discord Connection:** Linked Discord account, authorized server/channel summary, **Allow Remote Screenshots (ON/OFF)** toggle (default **OFF**), and plain-language permission explanation.
4. **Settings:** Start with Windows, minimize to tray, connection settings, screenshot quality/limits, privacy info, and disconnect account.
5. **About:** Application version, scope statement (screenshot-only utility), and license/support info.

## 3. Screenshot Selection Overlay (M1 Core Feature)

- Covers the target display(s) with a dimmed backdrop (no excessive animation).
- Left-click drag creates a selection rectangle with a high-contrast border and 8 move/resize handles (4 corners + 4 edges).
- Dragging inside the rectangle moves it; dragging any handle resizes it with appropriate cursor feedback.
- Displays live physical-pixel `width x height` dimensions outside the selection so nothing obstructs the captured area.
- `Enter` confirms a valid selection; `Escape` cancels immediately.
- Overlay is **closed/hidden before capture begins** so it never appears in the captured PNG.

## 4. Physical-Pixel Coordinate System

WPF renders in device-independent pixels (DIPs, 96 DPI base), whereas screen capture operates in **physical pixels**.

- Saved selection format:
  ```json
  {
    "monitorId": "MONITOR_IDENTIFIER",
    "x": 100,
    "y": 100,
    "width": 800,
    "height": 600
  }
  ```
- M1 converts WPF logical coordinates using the monitor's exact DPI transform (`PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice`) and clamps selections to monitor bounds.
- Multi-monitor negative coordinates, mixed-DPI layouts, monitor disconnection, and resolution changes are designed into the data model in M1 and fully hardened in M6.

## 5. Capture Engine Evaluation & Choice (M1)

M1 evaluated three native Windows capture APIs (zero game injection, memory reading, or window hooking):

| API | Strengths | Limitations / Notes |
|---|---|---|
| **GDI `BitBlt` (Selected for M1)** | Simple, deterministic single-frame capture of arbitrary physical-pixel rectangles (including negative multi-monitor coordinates), zero extra NuGet packages, no capture border | May return black frames for exclusive fullscreen D3D or DRM-protected surfaces; HDR displays may appear washed out |
| **DXGI Desktop Duplication** | GPU-accelerated, high compatibility with desktop composition | Higher complexity; requires D3D11 device lifecycle and handling `DXGI_ERROR_ACCESS_LOST` on mode changes |
| **`Windows.Graphics.Capture` (WGC)** | Modern WinRT capture API, compositor-integrated | Session-based (displays yellow capture border on older Windows builds unless borderless flag is supported/allowed); requires Windows SDK projection |

**Implementation:** `GdiScreenCaptureService` implements `IScreenCaptureService` in `apps/desktop/src/SnapCord.Desktop/Services/GdiScreenCaptureService.cs`, with strict `finally`-block GDI handle cleanup. See ADR-006 in [`docs/DECISIONS.md`](DECISIONS.md).

## 6. Authenticated HTTPS Polling & Upload

- **Polling Cadence:** Polls `GET /api/v1/devices/poll` approximately every **3–5 seconds** while idle, sending `Authorization: Bearer <device_token>` (decrypted from Windows DPAPI) and current status headers (`clientVersion`, `remoteScreenshotsEnabled`, `hasSavedRegion`).
- **Backoff:** Uses bounded exponential backoff with jitter during network failures and resets immediately upon recovery.
- **Local Request Validation:** Only processes typed `saved`-region screenshot requests matching its own device ID and unexpired `expiresAt`. Never accepts arbitrary remote commands.
- **Consent Gate:** Checks `Allow Remote Screenshots` locally before capturing; if OFF, reports `PERMISSION_DISABLED` to `POST /api/v1/captures/:requestId/fail` without capturing.
- **Upload Flow:** Requests a short-lived signed upload URL (`POST /api/v1/captures/:requestId/upload-url`), uploads PNG bytes to private Supabase Storage, and notifies `POST /api/v1/captures/:requestId/complete`.

## 7. Project Structure & Build Commands

```text
apps/desktop/
  SnapCord.sln
  src/
    SnapCord.Core/          # Pure models, DPI CoordinateConverter, SelectionGeometry, RegionStore, PreferencesStore
    SnapCord.Desktop/       # WPF app, app.manifest (PerMonitorV2), SelectionOverlayWindow, GdiScreenCaptureService, MainWindow
  tests/
    SnapCord.Core.Tests/    # xUnit unit tests (DPI, geometry, storage) + real Windows PNG capture tests
```

```powershell
dotnet build apps/desktop/SnapCord.sln
dotnet test apps/desktop/SnapCord.sln
dotnet run --project apps/desktop/src/SnapCord.Desktop/SnapCord.Desktop.csproj
```
