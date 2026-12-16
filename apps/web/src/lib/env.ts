const PLACEHOLDER_PREFIX = "REPLACE_WITH_";

function readEnvValue(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed.startsWith(PLACEHOLDER_PREFIX)) {
    return "";
  }
  return trimmed;
}

export const webEnv = {
  supabaseUrl: readEnvValue(import.meta.env.VITE_SUPABASE_URL),
  supabasePublishableKey: readEnvValue(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
  apiBaseUrl: readEnvValue(import.meta.env.VITE_API_BASE_URL),
  discordBotInviteUrl: readEnvValue(import.meta.env.VITE_DISCORD_BOT_INVITE_URL),
} as const;

export const isSupabaseConfigured =
  webEnv.supabaseUrl.length > 0 && webEnv.supabasePublishableKey.length > 0;
