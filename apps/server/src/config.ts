export interface ServerConfig {
  port: number;
  host: string;
  corsOrigin: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  discordBotToken: string;
  discordClientId: string;
  pairingCodeTtlSeconds: number;
  captureRequestTtlSeconds: number;
  heartbeatTimeoutSeconds: number;
  rateLimitMaxRequests: number;
  rateLimitWindowSeconds: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function readSecret(raw: string | undefined): string {
  const trimmed = raw?.trim() || "";
  if (trimmed.startsWith("REPLACE_WITH_")) return "";
  return trimmed;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: parsePositiveInt(env.PORT, 4000),
    host: env.HOST?.trim() || "0.0.0.0",
    corsOrigin: env.CORS_ORIGIN?.trim() || "http://localhost:5173",
    supabaseUrl: readSecret(env.SUPABASE_URL),
    supabaseServiceRoleKey: readSecret(env.SUPABASE_SERVICE_ROLE_KEY),
    discordBotToken: readSecret(env.DISCORD_BOT_TOKEN),
    discordClientId: readSecret(env.DISCORD_CLIENT_ID),
    pairingCodeTtlSeconds: parsePositiveInt(env.PAIRING_CODE_TTL_SECONDS, 600),
    captureRequestTtlSeconds: parsePositiveInt(env.CAPTURE_REQUEST_TTL_SECONDS, 30),
    heartbeatTimeoutSeconds: parsePositiveInt(env.HEARTBEAT_TIMEOUT_SECONDS, 60),
    rateLimitMaxRequests: parsePositiveInt(env.RATE_LIMIT_MAX_REQUESTS, 5),
    rateLimitWindowSeconds: parsePositiveInt(env.RATE_LIMIT_WINDOW_SECONDS, 60),
  };
}
