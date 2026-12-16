import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  Copy,
  Crop,
  Download,
  HelpCircle,
  KeyRound,
  ShieldCheck,
  Terminal,
} from "lucide-react";

const GUIDE_STEPS = [
  {
    number: "01",
    icon: KeyRound,
    title: "Sign in with Discord",
    summary: "Create your SnapCord account in one click — no extra passwords.",
    bullets: [
      "Click Sign in with Discord in the top bar.",
      "Approve the Discord login prompt so SnapCord links to your immutable Discord User ID.",
      "You will land on your Dashboard with your Discord avatar and account ID synced.",
    ],
  },
  {
    number: "02",
    icon: Download,
    title: "Install & Pair Your Windows PC",
    summary: "Link your computer securely using a single-use pairing code.",
    bullets: [
      "Download and launch the SnapCord Windows app.",
      "On your web Dashboard, click Pair a New PC to generate an 8-character code (for example, ABCD-1234).",
      "Open the Overview tab in the Windows app, paste the code, and click Pair This PC.",
      "Your device token is encrypted locally with Windows DPAPI — never saved in plain text.",
    ],
  },
  {
    number: "03",
    icon: Crop,
    title: "Select & Save Your Screen Area",
    summary: "Choose the exact pixels you want Discord to capture.",
    bullets: [
      "Open the Screenshot tab in the Windows app and choose your monitor.",
      "Click Select Screenshot Area, drag a box over the area you want, and adjust any corner or edge handle.",
      "Press Enter to confirm (or Esc to cancel) and inspect the instant PNG preview.",
      "Click Save Selection so the Save Status reads Saved locally.",
    ],
  },
  {
    number: "04",
    icon: ShieldCheck,
    title: "Turn On Remote Screenshot Consent",
    summary: "SnapCord protects your privacy by keeping remote capture OFF by default.",
    bullets: [
      "Open the Discord Connection tab in the Windows app and check Allow Remote Screenshots.",
      "You can turn it OFF immediately at any time from the Discord Connection tab or by right-clicking the SnapCord icon in your Windows system tray.",
    ],
  },
  {
    number: "05",
    icon: Terminal,
    title: "Authorize a Discord Channel & Run /screenshot",
    summary: "Restrict captures to the exact Discord server and channel you approve.",
    bullets: [
      "Invite the official SnapCord bot to your Discord server using the button on your Dashboard.",
      "In Discord, type /screenshot in the channel you want to use — if it is not authorized yet, SnapCord privately replies with the exact Server ID and Channel ID to copy.",
      "Paste those two IDs into your Dashboard under Discord Integration and click Authorize Channel.",
      "Run /status to confirm everything is Online, then run /screenshot to receive your private PNG capture.",
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: "Why does /status say PC Status: Offline?",
    a: "Make sure the SnapCord Windows app is running (check your Windows system tray near the clock) and that the Overview tab shows Online (Connected). If you unlinked the PC from the Dashboard, pair it again with a fresh code.",
  },
  {
    q: "Why does /screenshot say 'This server or channel is not authorized'?",
    a: "For security, SnapCord only responds in channels you explicitly approve. Copy the exact Server ID and Channel ID shown in the bot's private reply, paste them into your Dashboard under Discord Integration, and click Authorize Channel.",
  },
  {
    q: "Why does /status say Saved Screen Region: Not selected?",
    a: "After drawing your rectangle in the Windows app, make sure you click the Save Selection button on the Screenshot tab so it saves to disk.",
  },
  {
    q: "Can other people in my Discord server see my screenshots or capture my PC?",
    a: "No. Every /screenshot request verifies your immutable Discord User ID against your paired PC, and replies are private (ephemeral — only visible to you). Nobody else can capture your computer.",
  },
];

export function TutorialPage() {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      setCopiedCmd(null);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-6 py-14">
      <div className="max-w-2xl">
        <p className="text-sm font-semibold" style={{ color: "var(--accent-warm)" }}>
          Beginner Setup Guide
        </p>
        <h1 className="mt-2 text-3xl font-extrabold md:text-4xl">
          Set up SnapCord in five minutes
        </h1>
        <p className="mt-3 text-base" style={{ color: "var(--text-secondary)" }}>
          No bot creation, no bot tokens, and no coding required. Follow these five steps from start
          to your first private screenshot in Discord.
        </p>
      </div>

      {/* Quick command bar */}
      <div
        className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5"
        style={{ backgroundColor: "var(--bg-obsidian)", color: "var(--text-on-dark)" }}
      >
        <div>
          <p className="text-sm font-semibold">Discord Slash Commands</p>
          <p className="text-xs" style={{ color: "var(--text-on-dark-muted)" }}>
            Click either command to copy it to your clipboard.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {["/status", "/screenshot"].map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => void copyCommand(cmd)}
              className="inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: "var(--bg-obsidian-elevated)",
                borderColor: "var(--border-dark)",
                color: "var(--text-on-dark)",
              }}
            >
              <code>{cmd}</code>
              {copiedCmd === cmd ? (
                <Check className="h-3.5 w-3.5" style={{ color: "var(--accent-warm-bright)" }} />
              ) : (
                <Copy className="h-3.5 w-3.5" style={{ color: "var(--text-on-dark-muted)" }} />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Visual Walkthrough Diagrams */}
      <section className="mt-10 grid gap-6">
        <figure className="snap-card overflow-hidden p-4">
          <img
            src="/guide-steps-1-3.jpg"
            alt="SnapCord Steps 1 to 3: Extract ZIP, Allow Windows SmartScreen, and Paste Pairing Code"
            className="w-full rounded-xl border object-cover"
            style={{ borderColor: "var(--border-soft)" }}
          />
          <figcaption className="mt-3 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Steps 01–03: Extract <code>SnapCord-v1.0.0-win-x64.zip</code>, click{" "}
            <strong>More info → Run anyway</strong> if Windows SmartScreen appears, and paste your
            pairing code into SnapCord.
          </figcaption>
        </figure>

        <figure className="snap-card overflow-hidden p-4">
          <img
            src="/guide-steps-4-6.jpg"
            alt="SnapCord Steps 4 to 6: Select and Save Screen Area, Enable Remote Consent, and Run /screenshot in Discord"
            className="w-full rounded-xl border object-cover"
            style={{ borderColor: "var(--border-soft)" }}
          />
          <figcaption className="mt-3 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Steps 04–06: Draw &amp; save your capture box, toggle <strong>Allow Remote Screenshots</strong>{" "}
            ON, and run <code>/screenshot</code> in your authorized Discord channel.
          </figcaption>
        </figure>
      </section>

      {/* 5 Step Cards */}
      <ol className="mt-10 space-y-5">
        {GUIDE_STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <li key={step.number} className="snap-card p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold"
                  style={{
                    backgroundColor: "var(--bg-obsidian)",
                    color: "var(--accent-warm-bright)",
                  }}
                >
                  {step.number}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
                    <h2 className="text-lg font-bold">{step.title}</h2>
                  </div>
                  <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                    {step.summary}
                  </p>
                  <ul className="mt-4 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                    {step.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2.5">
                        <span
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: "var(--accent-warm)" }}
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Troubleshooting FAQ */}
      <section className="mt-14">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
          <h2 className="text-2xl font-bold">Quick Troubleshooting</h2>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {FAQ_ITEMS.map((item) => (
            <article key={item.q} className="snap-card p-5">
              <h3 className="text-sm font-bold">{item.q}</h3>
              <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                {item.a}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-6" style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border-soft)" }}>
        <div>
          <p className="text-base font-bold">Ready to link your Windows PC?</p>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Open your Dashboard to generate a pairing code or grab the Windows app.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/download" className="rounded-xl border px-4 py-2.5 text-sm font-semibold" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-strong)", color: "var(--text-primary)" }}>
            Download App
          </Link>
          <Link to="/dashboard" className="snap-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold">
            Open Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
