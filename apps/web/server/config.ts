export interface ServerlessConfig {
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  discordBotToken: string;
  discordClientId: string;
  discordPublicKey: string;
  pairingCodeTtlSeconds: number;
  captureRequestTtlSeconds: number;
  heartbeatTimeoutSeconds: number;
  pollIntervalMs: number;
  storageBucket: string;
  rateLimitMaxPerMinute: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadServerlessConfig(
  env: Record<string, string | undefined> = process.env,
): ServerlessConfig {
  return {
    supabaseUrl: (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? "").trim(),
    supabaseServiceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
    discordBotToken: (env.DISCORD_BOT_TOKEN ?? "").trim(),
    discordClientId: (env.DISCORD_CLIENT_ID ?? "").trim(),
    discordPublicKey: (env.DISCORD_PUBLIC_KEY ?? "").trim(),
    pairingCodeTtlSeconds: parsePositiveInt(env.PAIRING_CODE_TTL_SECONDS, 600),
    captureRequestTtlSeconds: parsePositiveInt(env.CAPTURE_REQUEST_TTL_SECONDS, 45),
    heartbeatTimeoutSeconds: parsePositiveInt(env.HEARTBEAT_TIMEOUT_SECONDS, 30),
    pollIntervalMs: parsePositiveInt(env.DESKTOP_POLL_INTERVAL_MS, 4000),
    storageBucket: "temporary-screenshots",
    rateLimitMaxPerMinute: parsePositiveInt(env.RATE_LIMIT_MAX_PER_MINUTE, 6),
  };
}
