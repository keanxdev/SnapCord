import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { loadServerConfig } from "./config.js";
import { SupabaseUserAuthVerifier } from "./auth/userAuth.js";
import { SupabaseDeviceRepository } from "./store/deviceStore.js";
import { SupabaseDiscordRepository } from "./store/discordStore.js";
import { SupabaseScreenshotRequestRepository } from "./store/captureStore.js";
import { SlidingWindowRateLimiter } from "./discord/rateLimiter.js";
import { DiscordCommandHandler } from "./discord/commandHandler.js";
import { DiscordBotService } from "./discord/botService.js";
import { buildServer } from "./app.js";

async function main() {
  const config = loadServerConfig();

  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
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

  const deviceRepo = new SupabaseDeviceRepository(supabase);
  const discordRepo = new SupabaseDiscordRepository(supabase);
  const captureRepo = new SupabaseScreenshotRequestRepository(supabase);

  const { app, deviceHub, captureCoordinator } = await buildServer({
    config,
    repo: deviceRepo,
    discordRepo,
    captureRepo,
    authVerifier: new SupabaseUserAuthVerifier(supabase),
  });

  let botService: DiscordBotService | null = null;
  if (config.discordBotToken && config.discordClientId) {
    const rateLimiter = new SlidingWindowRateLimiter(
      config.rateLimitMaxRequests,
      config.rateLimitWindowSeconds * 1000,
    );
    const commandHandler = new DiscordCommandHandler({
      discordRepo,
      deviceRepo,
      isDeviceOnline: (deviceId) => deviceHub.isDeviceConnected(deviceId),
      rateLimiter,
      onAuthorizedScreenshot: (dispatch) => captureCoordinator.executeCapture(dispatch),
    });
    botService = new DiscordBotService(
      { botToken: config.discordBotToken, clientId: config.discordClientId },
      commandHandler,
    );
    await botService.start();
  } else {
    console.warn(
      "DISCORD_BOT_TOKEN or DISCORD_CLIENT_ID not configured — Discord bot disabled until configured.",
    );
  }

  app.addHook("onClose", async () => {
    if (botService) {
      await botService.stop();
    }
  });

  await app.listen({ port: config.port, host: config.host });
  console.log(`SnapCord backend listening on http://${config.host}:${config.port}`);
}

main().catch((err) => {
  console.error("Fatal server startup error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
