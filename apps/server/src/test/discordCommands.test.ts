import { describe, expect, it } from "vitest";
import { DiscordCommandHandler } from "../discord/commandHandler.js";
import { SlidingWindowRateLimiter } from "../discord/rateLimiter.js";
import { InMemoryDeviceRepository } from "../store/deviceStore.js";
import { InMemoryDiscordRepository } from "../store/discordStore.js";
import { buildServer } from "../app.js";
import { loadServerConfig } from "../config.js";
import type { IUserAuthVerifier } from "../auth/userAuth.js";

const GUILD_ID = "111111111111111111";
const CHANNEL_ID = "222222222222222222";
const OTHER_CHANNEL_ID = "333333333333333333";
const USER_A_DISCORD_ID = "444444444444444444";
const USER_B_DISCORD_ID = "555555555555555555";

async function setupHandler(rateLimitMax = 5) {
  const deviceRepo = new InMemoryDeviceRepository();
  const discordRepo = new InMemoryDiscordRepository();
  const onlineDevices = new Set<string>();

  discordRepo.registerDiscordUser(USER_A_DISCORD_ID, "user-a");

  const rateLimiter = new SlidingWindowRateLimiter(rateLimitMax, 60_000);
  const handler = new DiscordCommandHandler({
    discordRepo,
    deviceRepo,
    isDeviceOnline: (id) => onlineDevices.has(id),
    rateLimiter,
  });

  return { deviceRepo, discordRepo, onlineDevices, handler };
}

describe("M4 Discord Bot Authorization, Commands, and Rate Limiting", () => {
  it("rejects unauthorized Discord users and unauthorized channels", async () => {
    const { handler } = await setupHandler();

    const unknownUser = await handler.handleScreenshot({
      discordUserId: USER_B_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
    });
    expect(unknownUser.ephemeral).toBe(true);
    expect(unknownUser.errorCode).toBe("UNAUTHORIZED_USER");

    const unauthChannel = await handler.handleScreenshot({
      discordUserId: USER_A_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: OTHER_CHANNEL_ID,
    });
    expect(unauthChannel.errorCode).toBe("UNAUTHORIZED_CHANNEL");
  });

  it("enforces paired device, online status, remote consent, and saved region in order", async () => {
    const { deviceRepo, discordRepo, onlineDevices, handler } = await setupHandler();
    await discordRepo.authorizeGuildChannel("user-a", GUILD_ID, "My Server", CHANNEL_ID);

    // 1. Not paired
    const notPaired = await handler.handleScreenshot({
      discordUserId: USER_A_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
    });
    expect(notPaired.errorCode).toBe("DEVICE_NOT_PAIRED");

    // 2. Paired but offline
    const device = await deviceRepo.createDevice({
      userId: "user-a",
      deviceName: "MAIN-PC",
      deviceTokenHash: "hash-a",
      clientVersion: "0.1.0-m4",
    });
    const offline = await handler.handleScreenshot({
      discordUserId: USER_A_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
    });
    expect(offline.errorCode).toBe("DEVICE_OFFLINE");

    // 3. Online but Remote Screenshots OFF (default)
    onlineDevices.add(device.id);
    const disabled = await handler.handleScreenshot({
      discordUserId: USER_A_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
    });
    expect(disabled.errorCode).toBe("PERMISSION_DISABLED");

    // 4. Remote Screenshots ON but no region saved
    await deviceRepo.recordHeartbeat(device.id, {
      clientVersion: "0.1.0-m4",
      remoteScreenshotsEnabled: true,
      hasSavedRegion: false,
      heartbeatAt: new Date().toISOString(),
    });
    const noRegion = await handler.handleScreenshot({
      discordUserId: USER_A_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
    });
    expect(noRegion.errorCode).toBe("NO_REGION_SELECTED");

    // 5. Saved region + consent ON -> authorized routing succeeds
    await deviceRepo.recordHeartbeat(device.id, {
      clientVersion: "0.1.0-m4",
      remoteScreenshotsEnabled: true,
      hasSavedRegion: true,
      heartbeatAt: new Date().toISOString(),
    });
    const ok = await handler.handleScreenshot({
      discordUserId: USER_A_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
    });
    expect(ok.errorCode).toBeUndefined();
    expect(ok.content).toContain("MAIN-PC");

    // 6. /status reports real device details without leaking token hashes
    const status = await handler.handleStatus({
      discordUserId: USER_A_DISCORD_ID,
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
    });
    expect(status.ephemeral).toBe(true);
    expect(status.content).toContain("MAIN-PC");
    expect(status.content).toContain("Online");
    expect(status.content).not.toContain("hash-a");
  });

  it("enforces per-user rate limiting", async () => {
    const { deviceRepo, discordRepo, onlineDevices, handler } = await setupHandler(2);
    await discordRepo.authorizeGuildChannel("user-a", GUILD_ID, "My Server", CHANNEL_ID);

    const device = await deviceRepo.createDevice({
      userId: "user-a",
      deviceName: "RATE-PC",
      deviceTokenHash: "hash-rate",
      clientVersion: "0.1.0-m4",
    });
    onlineDevices.add(device.id);
    await deviceRepo.recordHeartbeat(device.id, {
      clientVersion: "0.1.0-m4",
      remoteScreenshotsEnabled: true,
      hasSavedRegion: true,
      heartbeatAt: new Date().toISOString(),
    });

    const ctx = { discordUserId: USER_A_DISCORD_ID, guildId: GUILD_ID, channelId: CHANNEL_ID };
    expect((await handler.handleScreenshot(ctx)).errorCode).toBeUndefined();
    expect((await handler.handleScreenshot(ctx)).errorCode).toBeUndefined();
    const third = await handler.handleScreenshot(ctx);
    expect(third.errorCode).toBe("RATE_LIMITED");
  });

  it("manages authorized guild/channel entries over REST with cross-account isolation", async () => {
    const deviceRepo = new InMemoryDeviceRepository();
    const discordRepo = new InMemoryDiscordRepository();
    const authVerifier: IUserAuthVerifier = {
      async verifyAccessToken(t) {
        if (t === "tok-a") return { userId: "user-a" };
        if (t === "tok-b") return { userId: "user-b" };
        return null;
      },
    };

    const { app } = await buildServer({
      config: loadServerConfig({}),
      repo: deviceRepo,
      discordRepo,
      authVerifier,
    });

    try {
      const putRes = await app.inject({
        method: "PUT",
        url: `/api/v1/discord/guilds/${GUILD_ID}`,
        headers: { authorization: "Bearer tok-a" },
        payload: { guildName: "Kean Server", channelId: CHANNEL_ID },
      });
      expect(putRes.statusCode).toBe(200);

      // User B sees 0 guilds
      const listB = await app.inject({
        method: "GET",
        url: "/api/v1/discord/guilds",
        headers: { authorization: "Bearer tok-b" },
      });
      expect(listB.json<{ guilds: unknown[] }>().guilds).toHaveLength(0);

      // User A sees 1 guild with 1 channel
      const listA = await app.inject({
        method: "GET",
        url: "/api/v1/discord/guilds",
        headers: { authorization: "Bearer tok-a" },
      });
      expect(listA.json<{ guilds: Array<{ guildId: string }> }>().guilds[0]?.guildId).toBe(GUILD_ID);

      // User A removes channel
      const delRes = await app.inject({
        method: "DELETE",
        url: `/api/v1/discord/guilds/${GUILD_ID}/channels/${CHANNEL_ID}`,
        headers: { authorization: "Bearer tok-a" },
      });
      expect(delRes.statusCode).toBe(204);
    } finally {
      await app.close();
    }
  });
});
