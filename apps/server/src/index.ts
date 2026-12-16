import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { loadServerConfig } from "./config.js";
import { SupabaseUserAuthVerifier } from "./auth/userAuth.js";
import { SupabaseDeviceRepository } from "./store/deviceStore.js";
import { buildServer } from "./app.js";

async function main() {
  const config = loadServerConfig();

  if (!config.supabaseUrl || !config.supabaseServiceRoleKey || config.supabaseServiceRoleKey.startsWith("REPLACE_WITH_")) {
    console.error(
      "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in apps/server/.env. Refusing to start.",
    );
    process.exit(1);
  }

  const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { app } = await buildServer({
    config,
    repo: new SupabaseDeviceRepository(supabase),
    authVerifier: new SupabaseUserAuthVerifier(supabase),
  });

  await app.listen({ port: config.port, host: config.host });
  console.log(`SnapCord backend listening on http://${config.host}:${config.port}`);
}

main().catch((err) => {
  console.error("Fatal server startup error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
