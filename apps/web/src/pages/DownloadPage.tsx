import { Link } from "react-router-dom";
import { CheckCircle2, Monitor, Shield } from "lucide-react";

export function DownloadPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-14">
      <h1 className="text-3xl font-bold md:text-4xl">Download SnapCord for Windows</h1>
      <p className="mt-3 max-w-2xl text-base" style={{ color: "var(--text-secondary)" }}>
        Native C# WPF desktop utility for Windows 10 and Windows 11 (64-bit). Lightweight,
        DPI-aware, and strictly screenshot-only.
      </p>

      <section
        className="mt-8 rounded-xl border p-6"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
        }}
      >
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <p className="text-sm font-semibold" style={{ color: "var(--accent-warm)" }}>
              Release Version: v1.0.0
            </p>
            <h2 className="mt-1 text-xl font-bold">SnapCord for Windows (64-bit)</h2>
            <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              Includes multi-monitor selection, Per-Monitor V2 DPI physical-pixel capture, Windows
              DPAPI device token encryption, system tray background operation, and official Discord
              remote screenshot integration.
            </p>
          </div>

          <Link
            to="/dashboard"
            className="shrink-0 rounded-lg px-5 py-2.5 text-sm font-semibold"
            style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
          >
            Go to Dashboard
          </Link>
        </div>

        <div
          className="mt-6 rounded-lg border p-4 text-xs"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-soft)",
          }}
        >
          <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
            Build &amp; package Windows x64 executable (Windows 10/11 + .NET 8+ SDK):
          </p>
          <pre className="mt-2 overflow-x-auto" style={{ color: "var(--text-secondary)" }}>
            <code>.\apps\desktop\packaging\publish-win-x64.ps1 -SelfContained</code>
          </pre>
        </div>
      </section>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section
          className="rounded-xl border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
            <h2 className="text-base font-semibold">System Requirements</h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm" style={{ color: "var(--text-secondary)" }}>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-success)" }} aria-hidden="true" />
              <span>Windows 10 (1903+) or Windows 11 (64-bit)</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-success)" }} aria-hidden="true" />
              <span>.NET 8.0 Desktop Runtime (x64)</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-success)" }} aria-hidden="true" />
              <span>No administrator privileges or kernel drivers required</span>
            </li>
          </ul>
        </section>

        <section
          className="rounded-xl border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
            <h2 className="text-base font-semibold">Release Notes</h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm" style={{ color: "var(--text-secondary)" }}>
            <li>
              <strong>v1.0.0 (Production Release):</strong> Complete end-to-end screenshot delivery,
              multi-monitor selector, system tray menu with 1-click remote consent toggle, Start
              with Windows option, and Inno Setup packaging scripts.
            </li>
            <li>
              <strong>v0.1.0 (M1–M5):</strong> Native WPF overlay, Supabase Discord OAuth2,
              DPAPI device pairing, Fastify WSS hub, and centralized Discord.js bot.
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}
