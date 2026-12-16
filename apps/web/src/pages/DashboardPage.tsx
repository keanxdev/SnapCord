import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type {
  AuthorizedGuildSummary,
  CreatePairingCodeResponse,
  DeviceSummary,
} from "@snapcord/contracts";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Camera,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  Laptop,
  LogOut,
  RefreshCw,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  authorizeDiscordChannel,
  createPairingCode,
  fetchAuthorizedGuilds,
  fetchUserDevices,
  removeAuthorizedDiscordChannel,
  removeAuthorizedDiscordGuild,
  revokeUserDevice,
} from "../lib/backendApi";
import { extractDiscordIdentity } from "../lib/discordIdentity";
import { webEnv } from "../lib/env";

export function DashboardPage() {
  const {
    session,
    user,
    profile,
    loading,
    error,
    profileWarning,
    isConfigured,
    signInWithDiscord,
    signOut,
    refreshProfile,
  } = useAuth();

  const [devices, setDevices] = useState<DeviceSummary[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<CreatePairingCodeResponse | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [guilds, setGuilds] = useState<AuthorizedGuildSummary[]>([]);
  const [guildIdInput, setGuildIdInput] = useState("");
  const [guildNameInput, setGuildNameInput] = useState("");
  const [channelIdInput, setChannelIdInput] = useState("");
  const [discordBusy, setDiscordBusy] = useState(false);
  const [discordError, setDiscordError] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    if (!session?.access_token) {
      setDevices([]);
      setGuilds([]);
      return;
    }
    setDevicesLoading(true);
    setDevicesError(null);
    try {
      const [deviceList, guildList] = await Promise.all([
        fetchUserDevices(session.access_token),
        fetchAuthorizedGuilds(session.access_token),
      ]);
      setDevices(deviceList);
      setGuilds(guildList);
    } catch (err) {
      setDevicesError(
        err instanceof Error
          ? err.message
          : "Could not reach SnapCord backend for live device status.",
      );
    } finally {
      setDevicesLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  // Auto-refresh devices while a pairing code is active so the dashboard updates automatically
  useEffect(() => {
    if (!pairingCode || !session?.access_token) return;
    const timer = window.setInterval(() => {
      void loadDevices();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [pairingCode, session?.access_token, loadDevices]);

  // Smart-paste helper: if user pastes the bot's reply containing both Server ID and Channel ID, auto-fill both!
  const handleSmartIdInput = (value: string, target: "guild" | "channel") => {
    const ids = value.match(/\b\d{15,25}\b/g);
    if (ids && ids.length >= 2) {
      setGuildIdInput(ids[0]!);
      setChannelIdInput(ids[1]!);
      return;
    }
    if (target === "guild") {
      setGuildIdInput(value);
    } else {
      setChannelIdInput(value);
    }
  };

  const handleGeneratePairingCode = async () => {
    if (!session?.access_token) return;
    setPairingBusy(true);
    setDevicesError(null);
    setCopiedCode(false);
    try {
      const created = await createPairingCode(session.access_token);
      setPairingCode(created);
    } catch (err) {
      setDevicesError(
        err instanceof Error ? err.message : "Failed to generate pairing code.",
      );
    } finally {
      setPairingBusy(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    if (!session?.access_token) return;
    setDevicesError(null);
    try {
      await revokeUserDevice(session.access_token, deviceId);
      await loadDevices();
    } catch (err) {
      setDevicesError(err instanceof Error ? err.message : "Failed to revoke device.");
    }
  };

  const handleCopyCode = async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode.code);
      setCopiedCode(true);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleAuthorizeChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;
    setDiscordBusy(true);
    setDiscordError(null);
    try {
      await authorizeDiscordChannel(
        session.access_token,
        guildIdInput.trim(),
        channelIdInput.trim(),
        guildNameInput.trim() || undefined,
      );
      setGuildIdInput("");
      setGuildNameInput("");
      setChannelIdInput("");
      await loadDevices();
    } catch (err) {
      setDiscordError(
        err instanceof Error ? err.message : "Failed to authorize Discord channel.",
      );
    } finally {
      setDiscordBusy(false);
    }
  };

  const handleRemoveChannel = async (guildId: string, channelId: string, remainingCount: number) => {
    if (!session?.access_token) return;
    setDiscordError(null);
    try {
      await removeAuthorizedDiscordChannel(session.access_token, guildId, channelId);
      // Auto-remove empty server when its last channel is removed
      if (remainingCount <= 1) {
        await removeAuthorizedDiscordGuild(session.access_token, guildId);
      }
      await loadDevices();
    } catch (err) {
      setDiscordError(err instanceof Error ? err.message : "Failed to remove channel.");
    }
  };

  const handleRemoveGuild = async (guildId: string) => {
    if (!session?.access_token) return;
    setDiscordError(null);
    try {
      await removeAuthorizedDiscordGuild(session.access_token, guildId);
      await loadDevices();
    } catch (err) {
      setDiscordError(err instanceof Error ? err.message : "Failed to remove server.");
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-20">
        <div
          className="rounded-xl border p-8 text-center"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <p className="text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
            Loading your SnapCord session...
          </p>
        </div>
      </main>
    );
  }

  if (!isConfigured) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16">
        <div
          className="rounded-xl border p-8"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div className="flex items-center gap-2.5" style={{ color: "var(--status-warning)" }}>
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <h1 className="text-xl font-bold">Supabase configuration required</h1>
          </div>
          <p className="mt-3 text-sm" style={{ color: "var(--text-secondary)" }}>
            To enable Discord OAuth2 sign-in and account profiles, copy{" "}
            <code>apps/web/.env.example</code> to <code>apps/web/.env.local</code> and provide your
            publishable key for Supabase project <code>kixofatnvkympeijukpf</code>.
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20">
        <div
          className="rounded-xl border p-8 text-center"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <h1 className="text-2xl font-bold">Sign in to your SnapCord Dashboard</h1>
          <p className="mt-3 text-sm" style={{ color: "var(--text-secondary)" }}>
            Authenticate with Discord to manage your linked Windows PC, authorized Discord channels,
            and screenshot settings.
          </p>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--status-danger-bg)",
                color: "var(--status-danger)",
              }}
            >
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={() => void signInWithDiscord()}
            className="mt-6 rounded-lg px-5 py-2.5 text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
          >
            Sign in with Discord
          </button>
        </div>
      </main>
    );
  }

  const fallbackIdentity = extractDiscordIdentity(user);
  const displayName = profile?.discordUsername ?? fallbackIdentity?.discordUsername ?? "Discord User";
  const discordUserId = profile?.discordUserId ?? fallbackIdentity?.discordUserId ?? "Unverified";
  const avatarUrl = profile?.discordAvatar ?? fallbackIdentity?.discordAvatar ?? null;

  const activeDevices = devices.filter((d) => d.status !== "revoked");
  const hasPairedDevice = activeDevices.length > 0;
  const hasOnlineDevice = activeDevices.some((d) => d.status === "online");
  const hasAuthorizedChannel = guilds.some((g) => g.channels.some((c) => c.authorized));

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">Dashboard</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
            Manage your Discord account, linked Windows desktop client, and authorized channels.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/guide"
            className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-soft)",
              color: "var(--text-primary)",
            }}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>Setup Guide</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              void refreshProfile();
              void loadDevices();
            }}
            className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium cursor-pointer"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-soft)",
              color: "var(--text-primary)",
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Live Quick-Start Setup Checklist for beginners */}
      <section
        aria-label="Quick-start setup checklist"
        className="snap-card mt-6 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Quick-Start Checklist</h2>
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            Follow these 4 steps, then run <code>/screenshot</code> in Discord
          </span>
        </div>
        <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "1. Discord signed in", done: Boolean(profile) },
            { label: "2. Windows PC paired", done: hasPairedDevice },
            { label: "3. Windows app online", done: hasOnlineDevice },
            { label: "4. Channel authorized", done: hasAuthorizedChannel },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
              style={{
                backgroundColor: item.done ? "var(--status-success-bg)" : "var(--bg-subtle)",
                borderColor: "var(--border-soft)",
                color: item.done ? "var(--status-success)" : "var(--text-secondary)",
              }}
            >
              {item.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      </section>

      {profileWarning && (
        <div
          role="status"
          className="mt-6 flex items-start gap-3 rounded-xl border p-4 text-sm"
          style={{
            backgroundColor: "var(--status-warning-bg)",
            borderColor: "var(--border-strong)",
            color: "var(--status-warning)",
          }}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{profileWarning}</span>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {/* 1. Account Card */}
        <section
          aria-labelledby="card-account"
          className="rounded-xl border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center justify-between">
            <h2 id="card-account" className="text-base font-semibold">
              Account
            </h2>
            <UserIcon className="h-4 w-4" style={{ color: "var(--text-muted)" }} aria-hidden="true" />
          </div>

          <div className="mt-5 flex items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={`${displayName} Discord avatar`}
                className="h-14 w-14 rounded-full border object-cover"
                style={{ borderColor: "var(--border-soft)" }}
              />
            ) : (
              <div
                className="flex h-14 w-14 items-center justify-center rounded-full text-lg font-bold"
                style={{ backgroundColor: "var(--bg-inset)", color: "var(--accent-primary)" }}
              >
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{displayName}</p>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Discord User ID: <code>{discordUserId}</code>
              </p>
              <p className="truncate text-xs" style={{ color: "var(--text-muted)" }}>
                Account ID: <code>{user.id}</code>
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t pt-4" style={{ borderColor: "var(--border-soft)" }}>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Profile synced: {profile ? "Yes (RLS protected)" : "Pending migration"}
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-soft)",
                color: "var(--text-primary)",
              }}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </section>

        {/* 2. Device Card */}
        <section
          aria-labelledby="card-device"
          className="rounded-xl border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center justify-between">
            <h2 id="card-device" className="text-base font-semibold">
              Linked Windows PCs
            </h2>
            <Laptop className="h-4 w-4" style={{ color: "var(--text-muted)" }} aria-hidden="true" />
          </div>

          {devicesError && (
            <p
              role="alert"
              className="mt-4 rounded-lg px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--status-warning-bg)",
                color: "var(--status-warning)",
              }}
            >
              {devicesError}
            </p>
          )}

          {pairingCode && (
            <div
              className="mt-4 rounded-xl border p-4"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--accent-warm)",
              }}
            >
              <p className="text-xs font-semibold" style={{ color: "var(--accent-warm)" }}>
                Single-use pairing code (expires {new Date(pairingCode.expiresAt).toLocaleTimeString()}):
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <code className="text-xl font-extrabold tracking-widest">{pairingCode.code}</code>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="snap-btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copiedCode ? "Copied!" : "Copy Code"}</span>
                </button>
              </div>
              <p className="mt-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                Next: Open <strong>SnapCord</strong> on your PC → click <strong>Paste</strong> → click{" "}
                <strong>Connect This PC</strong>. This card refreshes automatically.
              </p>
            </div>
          )}

          {devicesLoading ? (
            <p className="mt-5 text-sm" style={{ color: "var(--text-muted)" }}>
              Checking connected devices...
            </p>
          ) : activeDevices.length === 0 ? (
            <p className="mt-5 text-sm" style={{ color: "var(--text-secondary)" }}>
              No Windows PC paired yet. Generate a pairing code below and paste it inside the
              SnapCord desktop app.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {activeDevices.map((device) => (
                <li
                  key={device.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-soft)",
                  }}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{
                          backgroundColor:
                            device.status === "online"
                              ? "var(--status-success)"
                              : "var(--text-muted)",
                        }}
                      />
                      <p className="text-sm font-semibold">{device.deviceName}</p>
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                      Status: <strong>{device.status}</strong>
                      {device.lastHeartbeatAt
                        ? ` • Last heartbeat ${new Date(device.lastHeartbeatAt).toLocaleTimeString()}`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeDevice(device.id)}
                    className="rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-strong)",
                      color: "var(--status-danger)",
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={pairingBusy}
              onClick={() => void handleGeneratePairingCode()}
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
            >
              {pairingBusy ? "Generating code..." : "Pair a New PC"}
            </button>
          </div>
        </section>

        {/* 3. Discord Integration Card */}
        <section
          aria-labelledby="card-discord"
          className="rounded-xl border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center justify-between">
            <h2 id="card-discord" className="text-base font-semibold">
              Discord Integration
            </h2>
            <Bot className="h-4 w-4" style={{ color: "var(--text-muted)" }} aria-hidden="true" />
          </div>

          {discordError && (
            <p
              role="alert"
              className="mt-4 rounded-lg px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--status-danger-bg)",
                color: "var(--status-danger)",
              }}
            >
              {discordError}
            </p>
          )}

          {guilds.length === 0 ? (
            <div
              className="mt-4 rounded-xl border p-3.5 text-xs leading-relaxed"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-soft)",
                color: "var(--text-secondary)",
              }}
            >
              <strong style={{ color: "var(--text-primary)" }}>Easy setup tip:</strong> Invite the
              official SnapCord bot below, then type <code>/screenshot</code> in your Discord channel.
              The bot will reply with your exact Server ID &amp; Channel ID — you can even paste the
              whole message into the box below to auto-fill both!
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {guilds.map((g) => (
                <li
                  key={g.id}
                  className="rounded-lg border p-3 text-xs"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-soft)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">
                      {g.guildName || "Discord Server"} (<code>{g.guildId}</code>)
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleRemoveGuild(g.guildId)}
                      className="rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-strong)",
                        color: "var(--status-danger)",
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  {g.channels.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {g.channels.map((c) => (
                        <span
                          key={c.id}
                          className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-soft)",
                          }}
                        >
                          <code>#{c.channelId}</code>
                          <button
                            type="button"
                            onClick={() =>
                              void handleRemoveChannel(g.guildId, c.channelId, g.channels.length)
                            }
                            className="font-semibold cursor-pointer"
                            style={{ color: "var(--status-danger)" }}
                            aria-label={`Remove channel ${c.channelId}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={(e) => void handleAuthorizeChannel(e)} className="mt-4 space-y-2.5">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Discord Server ID (or paste bot message)"
                value={guildIdInput}
                onChange={(e) => handleSmartIdInput(e.target.value, "guild")}
                required
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-page)",
                  borderColor: "var(--border-soft)",
                }}
              />
              <input
                type="text"
                placeholder="Discord Channel ID"
                value={channelIdInput}
                onChange={(e) => handleSmartIdInput(e.target.value, "channel")}
                required
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-page)",
                  borderColor: "var(--border-soft)",
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                placeholder="Server name (optional)"
                value={guildNameInput}
                onChange={(e) => setGuildNameInput(e.target.value)}
                className="flex-1 rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-page)",
                  borderColor: "var(--border-soft)",
                }}
              />
              <button
                type="submit"
                disabled={discordBusy}
                className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
              >
                {discordBusy ? "Saving..." : "Authorize Channel"}
              </button>
            </div>
          </form>

          {webEnv.discordBotInviteUrl && (
            <div className="mt-4 border-t pt-3" style={{ borderColor: "var(--border-soft)" }}>
              <a
                href={webEnv.discordBotInviteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-lg border px-3.5 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }}
              >
                Invite Official SnapCord Bot
              </a>
            </div>
          )}
        </section>

        {/* 4. Screenshot Settings Card */}
        <section
          aria-labelledby="card-screenshot"
          className="rounded-xl border p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center justify-between">
            <h2 id="card-screenshot" className="text-base font-semibold">
              Screenshot Settings
            </h2>
            <Camera className="h-4 w-4" style={{ color: "var(--text-muted)" }} aria-hidden="true" />
          </div>

          <dl className="mt-5 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt style={{ color: "var(--text-secondary)" }}>Remote permission</dt>
              <dd className="font-medium">Controlled locally on PC (default OFF)</dd>
            </div>
            <div className="flex justify-between">
              <dt style={{ color: "var(--text-secondary)" }}>Selected device</dt>
              <dd className="font-medium" style={{ color: activeDevices[0] ? "var(--text-primary)" : "var(--text-muted)" }}>
                {activeDevices[0]
                  ? `${activeDevices[0].deviceName} (${activeDevices[0].status})`
                  : "None"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt style={{ color: "var(--text-secondary)" }}>Saved region</dt>
              <dd style={{ color: "var(--text-muted)" }}>Configured inside Windows app</dd>
            </div>
            <div className="flex justify-between">
              <dt style={{ color: "var(--text-secondary)" }}>Last screenshot request</dt>
              <dd style={{ color: "var(--text-muted)" }}>None yet</dd>
            </div>
          </dl>

          <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>
            For privacy, remote screenshot consent can only be toggled ON from the Windows desktop
            application itself.
          </p>
        </section>

        {/* 5. Download Card */}
        <section
          aria-labelledby="card-download"
          className="rounded-xl border p-6 lg:col-span-2"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4" style={{ color: "var(--accent-warm)" }} aria-hidden="true" />
                <h2 id="card-download" className="text-base font-semibold">
                  SnapCord for Windows
                </h2>
              </div>
              <p className="mt-1.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                Current release: <code>v1.0.0</code> (Windows 10/11 64-bit — native C# WPF on .NET
                8 with multi-monitor support, DPAPI encryption, and system tray operation).
              </p>
            </div>

            <Link
              to="/download"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold"
              style={{ backgroundColor: "var(--accent-primary)", color: "#ffffff" }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download &amp; Release Notes</span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
