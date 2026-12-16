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
              Current Milestone Release: v0.1.0-m1
            </p>
            <h2 className="mt-1 text-xl font-bold">Windows Screenshot Prototype</h2>
            <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              The standalone Windows installer is scheduled for Milestone 6 (Release Hardening).
              During early milestones, run the native WPF client directly from the repository with
              the .NET 8 Desktop Runtime.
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
            Run locally from source (Windows 10/11 + .NET 8+ SDK):
          </p>
          <pre className="mt-2 overflow-x-auto" style={{ color: "var(--text-secondary)" }}>
            <code>dotnet run --project apps/desktop/src/SnapCord.Desktop/SnapCord.Desktop.csproj</code>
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
              <strong>v0.1.0-m2 (Website &amp; Auth):</strong> Landing page, Discord OAuth2 sign-in
              via Supabase Auth, profile table with RLS, and account dashboard.
            </li>
            <li>
              <strong>v0.1.0-m1 (Desktop Prototype):</strong> Native WPF window, dimmed selection
              overlay with 8 resize handles, Per-Monitor V2 DPI physical-pixel capture, PNG preview,
              and local region persistence.
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}
