import { Link } from "react-router-dom";
import { Crop, Download, Lock, Monitor, ShieldCheck, Terminal } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const STEPS = [
  {
    step: "1",
    title: "Sign in with Discord",
    description:
      "Authenticate through Discord OAuth2 so SnapCord links your account to your immutable Discord User ID.",
  },
  {
    step: "2",
    title: "Install and pair on Windows",
    description:
      "Download the native WPF desktop utility and link your PC using a short-lived single-use pairing code.",
  },
  {
    step: "3",
    title: "Select your exact screen region",
    description:
      "Drag, move, and resize a physical-pixel capture frame on Windows, preview the PNG, and enable remote consent when ready.",
  },
  {
    step: "4",
    title: "Request with /screenshot",
    description:
      "Run /screenshot in your authorized Discord channel to receive an ephemeral PNG capture of your saved region.",
  },
];

export function LandingPage() {
  const { user, error, signInWithDiscord } = useAuth();

  return (
    <main>
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-16 md:pt-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">
              Capture one exact Windows screen region from Discord.
            </h1>
            <p className="mt-5 max-w-xl text-lg" style={{ color: "var(--text-secondary)" }}>
              SnapCord is a lightweight, screenshot-only Windows utility. Select a screen region,
              keep remote access off until you choose to enable it, and request on-demand PNG
              captures through one official Discord bot.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-lg border px-4 py-3 text-sm"
                style={{
                  backgroundColor: "var(--status-danger-bg)",
                  borderColor: "var(--border-strong)",
                  color: "var(--status-danger)",
                }}
              >
                {error}
              </div>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold"
                  style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
                >
                  Open Dashboard
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithDiscord()}
                  className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold cursor-pointer"
                  style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
                >
                  Sign in with Discord
                </button>
              )}

              <Link
                to="/download"
                className="inline-flex items-center gap-2 rounded-lg border px-5 py-3 text-sm font-semibold"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download for Windows</span>
              </Link>
            </div>
          </div>

          {/* Desktop utility preview summary panel */}
          <div className="lg:col-span-5">
            <div
              className="rounded-xl border p-6"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-soft)",
              }}
            >
              <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: "var(--border-soft)" }}>
                <div>
                  <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                    SnapCord Desktop Utility
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Native C# WPF (.NET 8) for Windows 10 &amp; 11
                  </p>
                </div>
                <Monitor className="h-5 w-5" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
              </div>

              <dl className="mt-5 space-y-4 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <dt style={{ color: "var(--text-secondary)" }}>Region selection</dt>
                  <dd className="text-right font-medium">Dimmed overlay, 8 resize handles, physical pixels</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt style={{ color: "var(--text-secondary)" }}>Remote consent default</dt>
                  <dd className="text-right font-medium">OFF until explicitly enabled</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt style={{ color: "var(--text-secondary)" }}>Credential protection</dt>
                  <dd className="text-right font-medium">Windows DPAPI (CurrentUser)</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt style={{ color: "var(--text-secondary)" }}>Discord bot setup</dt>
                  <dd className="text-right font-medium">Official centralized bot — no user token needed</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt style={{ color: "var(--text-secondary)" }}>Screenshot retention</dt>
                  <dd className="text-right font-medium">Ephemeral delivery — zero database storage</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* Core Features */}
      <section
        id="features"
        className="border-y py-16"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border-soft)",
        }}
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold md:text-3xl">
              Built strictly for clean, consent-first screenshots
            </h2>
            <p className="mt-2.5 text-base" style={{ color: "var(--text-secondary)" }}>
              No macro recording, no keyboard or mouse automation, and no open inbound ports on your
              computer.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            <article
              className="rounded-xl border p-6"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-soft)",
              }}
            >
              <Crop className="h-5 w-5" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">Interactive Region Selection</h3>
              <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                Draw, move, and resize your capture rectangle directly over your screen with
                Per-Monitor V2 DPI awareness and instant PNG preview.
              </p>
            </article>

            <article
              className="rounded-xl border p-6"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-soft)",
              }}
            >
              <Terminal className="h-5 w-5" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">One Official Discord Bot</h3>
              <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                Never create a custom bot or paste tokens into plaintext config files. Invite
                SnapCord once and use /screenshot and /status in your authorized channels.
              </p>
            </article>

            <article
              className="rounded-xl border p-6"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-soft)",
              }}
            >
              <ShieldCheck className="h-5 w-5" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">Local Consent &amp; Privacy</h3>
              <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                Remote screenshots start OFF by default. Every request verifies your immutable
                Discord User ID, authorized channel, and local desktop toggle before capturing.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-6 py-16">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold md:text-3xl">How SnapCord works</h2>
          <p className="mt-2.5 text-base" style={{ color: "var(--text-secondary)" }}>
            Four straightforward steps from sign-in to your first remote screenshot.
          </p>
        </div>

        <ol className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item) => (
            <li
              key={item.step}
              className="rounded-xl border p-5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-soft)",
              }}
            >
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold"
                style={{
                  backgroundColor: "var(--bg-inset)",
                  color: "var(--accent-primary)",
                }}
              >
                {item.step}
              </span>
              <h3 className="mt-4 text-base font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                {item.description}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Download CTA */}
      <section className="mx-auto max-w-6xl px-6 pb-20">
        <div
          className="flex flex-col items-start justify-between gap-6 rounded-xl border p-8 md:flex-row md:items-center"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-medium" style={{ color: "var(--accent-warm)" }}>
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Screenshot-only by design</span>
            </div>
            <h2 className="mt-2 text-2xl font-bold">Ready to set up your Windows PC?</h2>
            <p className="mt-1.5 text-sm" style={{ color: "var(--text-secondary)" }}>
              Sign in with Discord to create your SnapCord profile and get the Windows desktop app.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/download"
              className="rounded-lg border px-5 py-2.5 text-sm font-semibold"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            >
              View Download &amp; Requirements
            </Link>
            {!user && (
              <button
                type="button"
                onClick={() => void signInWithDiscord()}
                className="rounded-lg px-5 py-2.5 text-sm font-semibold cursor-pointer"
                style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
              >
                Sign in with Discord
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
