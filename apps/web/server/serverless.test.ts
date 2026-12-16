import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import type { AuthorizedGuildSummary, DeviceSummary } from "@snapcord/contracts";
import type { ServerlessConfig } from "./config.js";
import type { DiscordRestClient } from "./discordRest.js";
import { handleDiscordInteraction } from "./interactionsHandler.js";
import {
  deriveDeviceStatus,
  type CreateScreenshotRequestInput,
  type DeviceRecord,
  type ProfileRecord,
  type ScreenshotRequestRecord,
  type ServerlessStore,
} from "./store.js";
import { handleV1Request } from "./v1Router.js";

function createTestPngBuffer(width = 800, height = 600): Buffer {
  const buf = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  Buffer.from("IHDR", "ascii").copy(buf, 12);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function generateEd25519TestKeys(): {
  publicKeyHex: string;
  sign: (timestamp: string, rawBody: string) => string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  // Last 32 bytes of Ed25519 SPKI DER are the raw public key bytes.
  const publicKeyHex = spki.subarray(spki.length - 32).toString("hex");
  return {
    publicKeyHex,
    sign: (timestamp: string, rawBody: string) =>
      crypto.sign(null, Buffer.from(timestamp + rawBody, "utf8"), privateKey).toString("hex"),
  };
}

class InMemoryServerlessStore implements ServerlessStore {
  profiles = new Map<string, ProfileRecord>();
  pairingCodes = new Map<string, { userId: string; expiresAt: string; usedAt: string | null }>();
  devices = new Map<string, DeviceRecord & { tokenHash: string }>();
  guilds = new Map<string, AuthorizedGuildSummary[]>();
  requests = new Map<string, ScreenshotRequestRecord>();
  storage = new Map<string, Buffer>();
  deletedPaths: string[] = [];

  async verifyUserAccessToken(accessToken: string): Promise<{ userId: string } | null> {
    if (accessToken === "user-token-1") return { userId: "user-1" };
    if (accessToken === "user-token-2") return { userId: "user-2" };
    return null;
  }

  async getProfileByDiscordUserId(discordUserId: string): Promise<ProfileRecord | null> {
    return this.profiles.get(discordUserId) ?? null;
  }

  async createPairingCode(userId: string, codeHash: string, expiresAt: string): Promise<void> {
    this.pairingCodes.set(codeHash, { userId, expiresAt, usedAt: null });
  }

  async redeemPairingCode(
    codeHash: string,
    deviceName: string,
    clientVersion: string,
    deviceTokenHash: string,
  ): Promise<{ deviceId: string; deviceName: string } | null> {
    const entry = this.pairingCodes.get(codeHash);
    if (!entry || entry.usedAt || Date.parse(entry.expiresAt) <= Date.now()) return null;
    entry.usedAt = new Date().toISOString();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.devices.set(id, {
      id,
      userId: entry.userId,
      deviceName,
      clientVersion,
      status: "online",
      remoteScreenshotsEnabled: false,
      hasSavedRegion: false,
      lastHeartbeatAt: now,
      lastConnectedAt: now,
      createdAt: now,
      tokenHash: deviceTokenHash,
    });
    return { deviceId: id, deviceName };
  }

  async listDevices(userId: string): Promise<DeviceSummary[]> {
    return [...this.devices.values()]
      .filter((d) => d.userId === userId)
      .map((d) => ({
        id: d.id,
        deviceName: d.deviceName,
        clientVersion: d.clientVersion,
        status: deriveDeviceStatus(d.status, d.lastHeartbeatAt, 30),
        remoteScreenshotsEnabled: d.remoteScreenshotsEnabled,
        hasSavedRegion: d.hasSavedRegion,
        lastHeartbeatAt: d.lastHeartbeatAt,
        lastConnectedAt: d.lastConnectedAt,
        createdAt: d.createdAt,
      }));
  }

  async getActiveDeviceForUser(userId: string): Promise<DeviceRecord | null> {
    const candidates = [...this.devices.values()]
      .filter((d) => d.userId === userId && d.status !== "revoked")
      .map((d) => ({
        ...d,
        status: deriveDeviceStatus(d.status, d.lastHeartbeatAt, 30),
      }));
    return candidates.find((d) => d.status === "online") ?? candidates[0] ?? null;
  }

  async getDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null> {
    const found = [...this.devices.values()].find((d) => d.tokenHash === tokenHash);
    if (!found) return null;
    return {
      ...found,
      status: deriveDeviceStatus(found.status, found.lastHeartbeatAt, 30),
    };
  }

  async updateDeviceHeartbeat(
    deviceId: string,
    update: {
      clientVersion?: string | undefined;
      remoteScreenshotsEnabled?: boolean | undefined;
      hasSavedRegion?: boolean | undefined;
    },
  ): Promise<void> {
    const dev = this.devices.get(deviceId);
    if (!dev || dev.status === "revoked") return;
    dev.status = "online";
    dev.lastHeartbeatAt = new Date().toISOString();
    dev.lastConnectedAt = dev.lastHeartbeatAt;
    if (update.clientVersion !== undefined) dev.clientVersion = update.clientVersion;
    if (update.remoteScreenshotsEnabled !== undefined) {
      dev.remoteScreenshotsEnabled = update.remoteScreenshotsEnabled;
    }
    if (update.hasSavedRegion !== undefined) dev.hasSavedRegion = update.hasSavedRegion;
  }

  async revokeDevice(userId: string, deviceId: string): Promise<DeviceSummary | null> {
    const dev = this.devices.get(deviceId);
    if (!dev || dev.userId !== userId) return null;
    dev.status = "revoked";
    return (await this.listDevices(userId)).find((d) => d.id === deviceId) ?? null;
  }

  async rotateDeviceToken(
    userId: string,
    deviceId: string,
    newTokenHash: string,
  ): Promise<DeviceSummary | null> {
    const dev = this.devices.get(deviceId);
    if (!dev || dev.userId !== userId || dev.status === "revoked") return null;
    dev.tokenHash = newTokenHash;
    dev.status = "offline";
    return (await this.listDevices(userId)).find((d) => d.id === deviceId) ?? null;
  }

  async listAuthorizedGuilds(userId: string): Promise<AuthorizedGuildSummary[]> {
    return this.guilds.get(userId) ?? [];
  }

  async upsertAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
    guildName?: string,
  ): Promise<AuthorizedGuildSummary> {
    const list = this.guilds.get(userId) ?? [];
    let guild = list.find((g) => g.guildId === guildId);
    if (!guild) {
      guild = {
        id: crypto.randomUUID(),
        guildId,
        guildName: guildName ?? null,
        authorized: true,
        channels: [],
      };
      list.push(guild);
      this.guilds.set(userId, list);
    }
    if (!guild.channels.some((c) => c.channelId === channelId)) {
      guild.channels.push({ id: crypto.randomUUID(), channelId, authorized: true });
    }
    return guild;
  }

  async removeAuthorizedGuild(userId: string, guildId: string): Promise<boolean> {
    const list = this.guilds.get(userId) ?? [];
    const next = list.filter((g) => g.guildId !== guildId);
    this.guilds.set(userId, next);
    return next.length !== list.length;
  }

  async removeAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const list = this.guilds.get(userId) ?? [];
    const guild = list.find((g) => g.guildId === guildId);
    if (!guild) return false;
    const before = guild.channels.length;
    guild.channels = guild.channels.filter((c) => c.channelId !== channelId);
    return guild.channels.length !== before;
  }

  async isGuildChannelAuthorized(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const list = this.guilds.get(userId) ?? [];
    const guild = list.find((g) => g.guildId === guildId && g.authorized);
    return Boolean(guild?.channels.some((c) => c.channelId === channelId && c.authorized));
  }

  async countRecentRequests(userId: string, sinceIso: string): Promise<number> {
    const since = Date.parse(sinceIso);
    return [...this.requests.values()].filter(
      (r) => r.userId === userId && Date.parse(r.requestedAt) >= since,
    ).length;
  }

  async createScreenshotRequest(
    input: CreateScreenshotRequestInput,
  ): Promise<ScreenshotRequestRecord> {
    const record: ScreenshotRequestRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      deviceId: input.deviceId,
      discordUserId: input.discordUserId,
      guildId: input.guildId,
      channelId: input.channelId,
      status: "pending",
      interactionToken: input.interactionToken,
      storageObjectPath: null,
      claimedAt: null,
      requestedAt: new Date().toISOString(),
      completedAt: null,
      expiresAt: input.expiresAt,
      failureReason: null,
    };
    this.requests.set(record.id, record);
    return record;
  }

  async claimNextPendingRequest(deviceId: string): Promise<ScreenshotRequestRecord | null> {
    const now = Date.now();
    for (const r of this.requests.values()) {
      if (r.deviceId === deviceId && r.status === "pending" && Date.parse(r.expiresAt) <= now) {
        r.status = "expired";
        r.failureReason = "REQUEST_EXPIRED";
        r.interactionToken = null;
      }
    }
    const next = [...this.requests.values()]
      .filter((r) => r.deviceId === deviceId && r.status === "pending" && Date.parse(r.expiresAt) > now)
      .sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt))[0];
    if (!next) return null;
    next.status = "capturing";
    next.claimedAt = new Date().toISOString();
    return { ...next };
  }

  async getScreenshotRequestById(requestId: string): Promise<ScreenshotRequestRecord | null> {
    const r = this.requests.get(requestId);
    return r ? { ...r } : null;
  }

  async setScreenshotStoragePath(requestId: string, storagePath: string): Promise<void> {
    const r = this.requests.get(requestId);
    if (r) r.storageObjectPath = storagePath;
  }

  async completeScreenshotRequest(requestId: string): Promise<void> {
    const r = this.requests.get(requestId);
    if (r) {
      r.status = "completed";
      r.completedAt = new Date().toISOString();
      r.interactionToken = null;
      r.storageObjectPath = null;
    }
  }

  async failScreenshotRequest(
    requestId: string,
    reason: string,
    status: "failed" | "expired" = "failed",
  ): Promise<void> {
    const r = this.requests.get(requestId);
    if (r) {
      r.status = status;
      r.failureReason = reason;
      r.interactionToken = null;
      r.storageObjectPath = null;
    }
  }

  async createSignedUploadUrl(storagePath: string): Promise<{ signedUrl: string }> {
    return { signedUrl: `https://storage.example.test/upload/sign/${storagePath}` };
  }

  async downloadTemporaryScreenshot(storagePath: string): Promise<Buffer> {
    const buf = this.storage.get(storagePath);
    if (!buf) throw new Error("Object not found");
    return buf;
  }

  async deleteTemporaryScreenshot(storagePath: string): Promise<void> {
    this.storage.delete(storagePath);
    this.deletedPaths.push(storagePath);
  }
}

describe("SnapCord Serverless Architecture (Vercel Functions + Discord HTTP Interactions + Polling)", () => {
  const keys = generateEd25519TestKeys();
  const baseConfig: ServerlessConfig = {
    supabaseUrl: "https://example.supabase.co",
    supabaseServiceRoleKey: "service-role-test",
    discordBotToken: "bot-token-test",
    discordClientId: "123456789012345678",
    discordPublicKey: keys.publicKeyHex,
    pairingCodeTtlSeconds: 600,
    captureRequestTtlSeconds: 45,
    heartbeatTimeoutSeconds: 30,
    pollIntervalMs: 4000,
    storageBucket: "temporary-screenshots",
    rateLimitMaxPerMinute: 6,
  };

  function makeSignedInteractionRequest(payload: unknown): Request {
    const rawBody = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = keys.sign(timestamp, rawBody);
    return new Request("https://snapcord.vercel.app/api/discord/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-signature-ed25519": signature,
        "x-signature-timestamp": timestamp,
      },
      body: rawBody,
    });
  }

  it("verifies Ed25519 signatures and responds to Discord PING with PONG", async () => {
    const store = new InMemoryServerlessStore();

    // Missing/invalid signature -> 401
    const badReq = new Request("https://snapcord.vercel.app/api/discord/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-signature-ed25519": "00".repeat(64),
        "x-signature-timestamp": "123456",
      },
      body: JSON.stringify({ type: 1 }),
    });
    const badRes = await handleDiscordInteraction(badReq, baseConfig, store);
    expect(badRes.status).toBe(401);

    // Valid signed PING -> 200 PONG
    const pingRes = await handleDiscordInteraction(
      makeSignedInteractionRequest({ type: 1 }),
      baseConfig,
      store,
    );
    expect(pingRes.status).toBe(200);
    expect(await pingRes.json()).toEqual({ type: 1 });
  });

  it("executes the full serverless /screenshot -> poll -> signed Storage -> complete -> Discord REST -> cleanup lifecycle", async () => {
    const store = new InMemoryServerlessStore();
    store.profiles.set("999000111222333444", {
      id: "user-1",
      discordUserId: "999000111222333444",
      discordUsername: "kean",
    });

    const deliveredAttachments: Array<{ token: string; size: number; content: string }> = [];
    const editedMessages: Array<{ token: string; content: string }> = [];
    const discordRest: DiscordRestClient = {
      async editOriginalMessage(_appId, token, content) {
        editedMessages.push({ token, content });
      },
      async sendScreenshotAttachment(_appId, token, pngBytes, content) {
        deliveredAttachments.push({ token, size: pngBytes.length, content });
      },
    };

    // 1. User generates pairing code and pairs desktop device
    const codeRes = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/pairing-codes", {
        method: "POST",
        headers: { Authorization: "Bearer user-token-1" },
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(codeRes.status).toBe(201);
    const { code } = (await codeRes.json()) as { code: string };

    const pairRes = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/devices/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, deviceName: "Gaming-PC", clientVersion: "1.0.0" }),
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(pairRes.status).toBe(201);
    const { deviceToken } = (await pairRes.json()) as { deviceId: string; deviceToken: string };

    // 2. Authorize guild & channel
    const guildRes = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/discord/guilds/111111111111111111", {
        method: "PUT",
        headers: {
          Authorization: "Bearer user-token-1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ channelId: "222222222222222222", guildName: "My Server" }),
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(guildRes.status).toBe(200);

    // 3. Desktop polls while idle (updates remoteScreenshotsEnabled=true, hasSavedRegion=true)
    const idlePoll = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/devices/poll", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${deviceToken}`,
          "X-SnapCord-Client-Version": "1.0.0",
          "X-SnapCord-Remote-Enabled": "true",
          "X-SnapCord-Has-Region": "true",
        },
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(idlePoll.status).toBe(200);
    const idleBody = (await idlePoll.json()) as { pendingRequest: null; nextPollMs: number };
    expect(idleBody.pendingRequest).toBeNull();
    expect(idleBody.nextPollMs).toBe(4000);

    // 4. Discord sends signed /screenshot interaction -> immediate deferred ephemeral ACK (type 5)
    const interactionRes = await handleDiscordInteraction(
      makeSignedInteractionRequest({
        type: 2,
        token: "interaction-tok-abc",
        guild_id: "111111111111111111",
        channel_id: "222222222222222222",
        data: { name: "screenshot" },
        member: { user: { id: "999000111222333444" } },
      }),
      baseConfig,
      store,
    );
    expect(interactionRes.status).toBe(200);
    expect(await interactionRes.json()).toEqual({ type: 5, data: { flags: 64 } });

    // 5. Desktop polls -> claims pending request; immediate second poll gets null (no duplicate delivery)
    const poll1 = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/devices/poll", {
        method: "GET",
        headers: { Authorization: `Bearer ${deviceToken}` },
      }),
      baseConfig,
      store,
      discordRest,
    );
    const poll1Body = (await poll1.json()) as {
      pendingRequest: { requestId: string; region: string; expiresAt: string } | null;
    };
    expect(poll1Body.pendingRequest).not.toBeNull();
    const requestId = poll1Body.pendingRequest!.requestId;

    const poll2 = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/devices/poll", {
        method: "GET",
        headers: { Authorization: `Bearer ${deviceToken}` },
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(((await poll2.json()) as { pendingRequest: null }).pendingRequest).toBeNull();

    // 6. Desktop requests short-lived signed upload URL
    const uploadUrlRes = await handleV1Request(
      new Request(`https://snapcord.vercel.app/api/v1/captures/${requestId}/upload-url`, {
        method: "POST",
        headers: { Authorization: `Bearer ${deviceToken}` },
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(uploadUrlRes.status).toBe(200);
    const { storagePath } = (await uploadUrlRes.json()) as { storagePath: string };
    expect(storagePath).toBe(`user-1/${requestId}.png`);

    // 7. Desktop uploads valid PNG to private Storage & calls /complete
    store.storage.set(storagePath, createTestPngBuffer(1280, 720));

    const completeRes = await handleV1Request(
      new Request(`https://snapcord.vercel.app/api/v1/captures/${requestId}/complete`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${deviceToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ width: 1280, height: 720, mimeType: "image/png" }),
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(completeRes.status).toBe(200);

    // 8. Verify Discord attachment was sent, temporary Storage object deleted, and interaction_token cleared
    expect(deliveredAttachments).toHaveLength(1);
    expect(deliveredAttachments[0]!.token).toBe("interaction-tok-abc");
    expect(store.storage.has(storagePath)).toBe(false);
    expect(store.deletedPaths).toContain(storagePath);
    const finalRecord = await store.getScreenshotRequestById(requestId);
    expect(finalRecord?.status).toBe("completed");
    expect(finalRecord?.interactionToken).toBeNull();

    // 9. Duplicate completion is rejected (409)
    const dupRes = await handleV1Request(
      new Request(`https://snapcord.vercel.app/api/v1/captures/${requestId}/complete`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${deviceToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ width: 1280, height: 720, mimeType: "image/png" }),
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(dupRes.status).toBe(409);
  });

  it("rejects invalid PNG uploads, cleans up private Storage, and blocks revoked devices", async () => {
    const store = new InMemoryServerlessStore();
    store.profiles.set("555000111222333444", {
      id: "user-1",
      discordUserId: "555000111222333444",
      discordUsername: "tester",
    });

    const editedMessages: string[] = [];
    const discordRest: DiscordRestClient = {
      async editOriginalMessage(_appId, _token, content) {
        editedMessages.push(content);
      },
      async sendScreenshotAttachment() {
        throw new Error("Should not deliver invalid PNG");
      },
    };

    const codeRes = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/pairing-codes", {
        method: "POST",
        headers: { Authorization: "Bearer user-token-1" },
      }),
      baseConfig,
      store,
      discordRest,
    );
    const { code } = (await codeRes.json()) as { code: string };

    const pairRes = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/devices/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, deviceName: "Work-PC", clientVersion: "1.0.0" }),
      }),
      baseConfig,
      store,
      discordRest,
    );
    const { deviceId, deviceToken } = (await pairRes.json()) as {
      deviceId: string;
      deviceToken: string;
    };

    await store.upsertAuthorizedChannel("111111111111111111", "111111111111111111", "222222222222222222");
    await store.upsertAuthorizedChannel("user-1", "111111111111111111", "222222222222222222");
    await store.updateDeviceHeartbeat(deviceId, {
      remoteScreenshotsEnabled: true,
      hasSavedRegion: true,
    });

    await handleDiscordInteraction(
      makeSignedInteractionRequest({
        type: 2,
        token: "tok-bad-png",
        guild_id: "111111111111111111",
        channel_id: "222222222222222222",
        data: { name: "screenshot" },
        member: { user: { id: "555000111222333444" } },
      }),
      baseConfig,
      store,
    );

    const poll = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/devices/poll", {
        method: "GET",
        headers: { Authorization: `Bearer ${deviceToken}` },
      }),
      baseConfig,
      store,
      discordRest,
    );
    const { pendingRequest } = (await poll.json()) as {
      pendingRequest: { requestId: string };
    };

    const uploadUrlRes = await handleV1Request(
      new Request(
        `https://snapcord.vercel.app/api/v1/captures/${pendingRequest.requestId}/upload-url`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${deviceToken}` },
        },
      ),
      baseConfig,
      store,
      discordRest,
    );
    const { storagePath } = (await uploadUrlRes.json()) as { storagePath: string };
    // Put non-PNG junk into storage
    store.storage.set(storagePath, Buffer.from("NOT_A_PNG_FILE_AT_ALL_1234567890"));

    const completeRes = await handleV1Request(
      new Request(
        `https://snapcord.vercel.app/api/v1/captures/${pendingRequest.requestId}/complete`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${deviceToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ width: 100, height: 100, mimeType: "image/png" }),
        },
      ),
      baseConfig,
      store,
      discordRest,
    );
    expect(completeRes.status).toBe(400);
    expect(store.storage.has(storagePath)).toBe(false);
    expect(editedMessages[0]).toContain("failed validation");

    // Revoke device -> immediate 401 on poll
    const revokeRes = await handleV1Request(
      new Request(`https://snapcord.vercel.app/api/v1/devices/${deviceId}/revoke`, {
        method: "POST",
        headers: { Authorization: "Bearer user-token-1" },
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(revokeRes.status).toBe(200);

    const revokedPoll = await handleV1Request(
      new Request("https://snapcord.vercel.app/api/v1/devices/poll", {
        method: "GET",
        headers: { Authorization: `Bearer ${deviceToken}` },
      }),
      baseConfig,
      store,
      discordRest,
    );
    expect(revokedPoll.status).toBe(401);
  });
});
