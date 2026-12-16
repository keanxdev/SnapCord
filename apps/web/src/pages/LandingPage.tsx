import { Link } from "react-router-dom";
import { BookOpen, Crop, Download, Lock, ShieldCheck, Terminal } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { SnapCordLogo } from "../components/SnapCordLogo";

const STEPS = [
  {
    step: "01",
    title: "Sign in with Discord",
    description:
      "Authenticate through Discord OAuth2 so SnapCord links to your immutable Discord User ID.",
  },
  {
    step: "02",
    title: "Install & pair on Windows",
    description:
      "Download the native WPF desktop utility and link your PC with a short-lived pairing code.",
  },
  {
    step: "03",
    title: "Select & save your region",
    description:
      "Drag, move, and resize a physical-pixel capture box on Windows, then enable remote consent.",
  },
  {
    step: "04",
    title: "Run /screenshot in Discord",
    description:
      "Receive a private (ephemeral) PNG screenshot of your saved screen area in seconds.",
  },
];

export function LandingPage() {
  const { user, error, signInWithDiscord } = useAuth();

  return (
    <main>
      {/* Hero */}
      <section className="snap-grid-backdrop border-b" style={{ borderColor: "var(--border-soft)" }}>
        <div className="mx-auto max-w-6xl px-6 pb-20 pt-16 md:pt-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h1 className="text-4xl font-extrabold leading-[1.1] md:text-5xl">
                Capture one exact Windows screen region from Discord.
              </h1>
              <p className="mt-5 max-w-xl text-lg" style={{ color: "var(--text-secondary)" }}>
                SnapCord is a lightweight, screenshot-only Windows utility. Select any screen
                region, keep remote capture off until you choose to enable it, and request private
                PNG snapshots through one official Discord bot.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border px-4 py-3 text-sm"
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
                    className="snap-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold"
                  >
                    Open Dashboard
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signInWithDiscord()}
                    className="snap-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer"
                  >
                    Sign in with Discord
                  </button>
                )}

                <Link
                  to="/download"
                  className="inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download for Windows</span>
                </Link>

                <Link
                  to="/guide"
                  className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-semibold hover:underline"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  <span>5-min Beginner Guide</span>
                </Link>
              </div>
            </div>

            {/* Obsidian Precision Preview Card */}
            <div className="lg:col-span-5">
              <div
                className="rounded-2xl border p-6"
                style={{
                  backgroundColor: "var(--bg-obsidian)",
                  borderColor: "var(--border-dark)",
                  color: "var(--text-on-dark)",
                  boxShadow: "var(--shadow-elevated)",
                }}
              >
                <div
                  className="flex items-center justify-between border-b pb-4"
                  style={{ borderColor: "var(--border-dark)" }}
                >
                  <div className="flex items-center gap-3">
                    <SnapCordLogo size={36} />
                    <div>
                      <p className="text-sm font-bold" style={{ color: "var(--text-on-dark)" }}>
                        SnapCord Desktop v1.0.0
                      </p>
                      <p className="text-xs" style={{ color: "var(--text-on-dark-muted)" }}>
                        Native C# WPF (.NET 8) • Windows 10 &amp; 11
                      </p>
                    </div>
                  </div>
                </div>

                <dl className="mt-5 space-y-3.5 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <dt style={{ color: "var(--text-on-dark-muted)" }}>Region selector</dt>
                    <dd className="text-right font-medium">Dimmed overlay, 8 handles, DPI-aware</dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt style={{ color: "var(--text-on-dark-muted)" }}>Remote consent</dt>
                    <dd className="text-right font-medium" style={{ color: "var(--accent-warm-bright)" }}>
                      OFF by default
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt style={{ color: "var(--text-on-dark-muted)" }}>Token security</dt>
                    <dd className="text-right font-medium">Windows DPAPI encrypted</dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt style={{ color: "var(--text-on-dark-muted)" }}>Discord bot</dt>
                    <dd className="text-right font-medium">One official bot — zero bot tokens</dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt style={{ color: "var(--text-on-dark-muted)" }}>Image retention</dt>
                    <dd className="text-right font-medium">Ephemeral PNG — zero DB storage</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Features */}
      <section id="features" className="mx-auto max-w-6xl px-6 py-20">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-extrabold md:text-3xl">
            Built strictly for clean, consent-first screenshots
          </h2>
          <p className="mt-2.5 text-base" style={{ color: "var(--text-secondary)" }}>
            No macro recording, no keyboard or mouse automation, and no open inbound ports on your
            computer.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          <article className="snap-card p-6">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--accent-warm-soft)", color: "var(--accent-warm)" }}
            >
              <Crop className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-lg font-bold">Interactive Region Selection</h3>
            <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              Draw, move, and resize your capture box directly over any monitor with Per-Monitor V2
              DPI physical-pixel precision and instant PNG preview.
            </p>
          </article>

          <article className="snap-card p-6">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--accent-warm-soft)", color: "var(--accent-warm)" }}
            >
              <Terminal className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-lg font-bold">One Official Discord Bot</h3>
            <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              Never create a custom bot or paste tokens into plaintext config files. Invite SnapCord
              once and use <code>/screenshot</code> and <code>/status</code> in authorized channels.
            </p>
          </article>

          <article className="snap-card p-6">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--accent-warm-soft)", color: "var(--accent-warm)" }}
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-lg font-bold">Local Consent &amp; Privacy</h3>
            <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              Remote screenshots start OFF by default. Every request verifies your immutable Discord
              User ID, authorized channel, and local desktop toggle before capturing.
            </p>
          </article>
        </div>
      </section>

      {/* How it works */}
      <section
        id="how-it-works"
        className="border-y py-20"
        style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border-soft)" }}
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-extrabold md:text-3xl">How SnapCord works</h2>
              <p className="mt-2 text-base" style={{ color: "var(--text-secondary)" }}>
                Four straightforward steps from sign-in to your first private screenshot in Discord.
              </p>
            </div>
            <Link
              to="/guide"
              className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
              style={{ color: "var(--accent-warm)" }}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Read full beginner walkthrough</span>
            </Link>
          </div>

          <ol className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((item) => (
              <li key={item.step} className="snap-card p-5">
                <span
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-bold"
                  style={{
                    backgroundColor: "var(--bg-obsidian)",
                    color: "var(--accent-warm-bright)",
                  }}
                >
                  {item.step}
                </span>
                <h3 className="mt-4 text-base font-bold">{item.title}</h3>
                <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                  {item.description}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Download CTA */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div
          className="flex flex-col items-start justify-between gap-6 rounded-2xl p-8 md:flex-row md:items-center"
          style={{
            backgroundColor: "var(--bg-obsidian)",
            color: "var(--text-on-dark)",
            boxShadow: "var(--shadow-elevated)",
          }}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--accent-warm-bright)" }}>
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Screenshot-only by design</span>
            </div>
            <h2 className="mt-2 text-2xl font-extrabold" style={{ color: "var(--text-on-dark)" }}>
              Ready to set up your Windows PC?
            </h2>
            <p className="mt-1.5 text-sm" style={{ color: "var(--text-on-dark-muted)" }}>
              Sign in with Discord, follow the 5-minute beginner guide, and run your first /screenshot.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/guide"
              className="rounded-xl border px-5 py-2.5 text-sm font-semibold"
              style={{
                backgroundColor: "var(--bg-obsidian-elevated)",
                borderColor: "var(--border-dark)",
                color: "var(--text-on-dark)",
              }}
            >
              Beginner Guide
            </Link>
            {user ? (
              <Link
                to="/dashboard"
                className="snap-btn-accent rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                Open Dashboard
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithDiscord()}
                className="snap-btn-accent rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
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
