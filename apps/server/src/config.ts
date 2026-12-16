export interface ServerConfig {
  port: number;
  host: string;
  corsOrigin: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  pairingCodeTtlSeconds: number;
  heartbeatTimeoutSeconds: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: parsePositiveInt(env.PORT, 4000),
    host: env.HOST?.trim() || "0.0.0.0",
    corsOrigin: env.CORS_ORIGIN?.trim() || "http://localhost:5173",
    supabaseUrl: env.SUPABASE_URL?.trim() || "",
    supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "",
    pairingCodeTtlSeconds: parsePositiveInt(env.PAIRING_CODE_TTL_SECONDS, 600),
    heartbeatTimeoutSeconds: parsePositiveInt(env.HEARTBEAT_TIMEOUT_SECONDS, 60),
  };
}
