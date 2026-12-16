import { Link } from "react-router-dom";
import { BookOpen, CheckCircle2, Download, FolderArchive, Monitor, Shield } from "lucide-react";

const RELEASE_ZIP_URL =
  "https://github.com/keanxdev/SnapCord/releases/download/v1.0.0/SnapCord-v1.0.0-win-x64.zip";

export function DownloadPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-14">
      <h1 className="text-3xl font-extrabold md:text-4xl">Download SnapCord for Windows</h1>
      <p className="mt-3 max-w-2xl text-base" style={{ color: "var(--text-secondary)" }}>
        Native C# WPF desktop utility for Windows 10 and Windows 11 (64-bit). Self-contained —
        no extra runtimes or admin privileges required.
      </p>

      <section className="snap-card mt-8 p-6">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <p className="text-sm font-semibold" style={{ color: "var(--accent-warm)" }}>
              Release Version: v1.0.0 (Self-Contained Windows x64)
            </p>
            <h2 className="mt-1 text-xl font-bold">SnapCord-v1.0.0-win-x64.zip</h2>
            <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              Includes multi-monitor selection, Per-Monitor V2 DPI physical-pixel capture, Windows
              DPAPI device token encryption, system tray background operation, and official Discord
              remote screenshot integration.
            </p>
          </div>

          <a
            href={RELEASE_ZIP_URL}
            className="snap-btn-accent inline-flex shrink-0 items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download ZIP (v1.0.0)</span>
          </a>
        </div>

        {/* What happens after downloading the ZIP */}
        <div
          className="mt-6 rounded-xl border p-5"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center gap-2 text-sm font-bold">
            <FolderArchive className="h-4 w-4" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
            <span>What happens after you download the ZIP?</span>
          </div>
          <ol className="mt-3 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            <li>
              <strong>1. Extract the ZIP:</strong> Right-click <code>SnapCord-v1.0.0-win-x64.zip</code>{" "}
              and click <strong>Extract All...</strong> into any folder (for example, your Desktop or Documents).
            </li>
            <li>
              <strong>2. Open SnapCord.exe:</strong> Double-click <code>SnapCord.exe</code>. If Windows
              SmartScreen pops up (&ldquo;Windows protected your PC&rdquo;), click{" "}
              <strong>More info</strong> then <strong>Run anyway</strong> (normal for indie unsigned apps).
            </li>
            <li>
              <strong>3. Pair your PC:</strong> Open your{" "}
              <Link to="/dashboard" className="font-semibold underline">
                Dashboard
              </Link>
              , click <strong>Pair a New PC</strong>, paste the <code>XXXX-XXXX</code> code into
              SnapCord, and click <strong>Pair This PC</strong>.
            </li>
            <li>
              <strong>4. Select area &amp; enable consent:</strong> Choose your capture rectangle on
              the <strong>Screenshot</strong> tab, click <strong>Save Selection</strong>, then turn{" "}
              <strong>Allow Remote Screenshots</strong> ON.
            </li>
          </ol>

          <div className="mt-4">
            <Link
              to="/guide"
              className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
              style={{ color: "var(--accent-warm)" }}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View the full 5-minute Beginner Guide &amp; FAQ</span>
            </Link>
          </div>
        </div>
      </section>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section className="snap-card p-6">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
            <h2 className="text-base font-bold">System Requirements</h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm" style={{ color: "var(--text-secondary)" }}>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-success)" }} aria-hidden="true" />
              <span>Windows 10 (1903+) or Windows 11 (64-bit)</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-success)" }} aria-hidden="true" />
              <span>Self-contained ZIP — no separate .NET install required</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-success)" }} aria-hidden="true" />
              <span>No administrator privileges or kernel drivers required</span>
            </li>
          </ul>
        </section>

        <section className="snap-card p-6">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
            <h2 className="text-base font-bold">Release Notes</h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm" style={{ color: "var(--text-secondary)" }}>
            <li>
              <strong>v1.0.0 (Production Release):</strong> Complete end-to-end screenshot delivery,
              multi-monitor selector, custom SnapCord brand icon, system tray menu with 1-click
              remote consent toggle, Start with Windows option, and self-contained Windows ZIP.
            </li>
            <li>
              <strong>v0.1.0 (M1–M5):</strong> Native WPF overlay, Supabase Discord OAuth2,
              DPAPI device pairing, and official Discord slash commands.
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}
