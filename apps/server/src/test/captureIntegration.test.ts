import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { WS_PROTOCOL_VERSION, type CaptureRequestMessage } from "@snapcord/contracts";
import { buildServer } from "../app.js";
import type { IUserAuthVerifier } from "../auth/userAuth.js";
import { loadServerConfig } from "../config.js";
import { DiscordCommandHandler } from "../discord/commandHandler.js";
import { SlidingWindowRateLimiter } from "../discord/rateLimiter.js";
import { InMemoryScreenshotRequestRepository } from "../store/captureStore.js";
import { InMemoryDeviceRepository } from "../store/deviceStore.js";
import { InMemoryDiscordRepository } from "../store/discordStore.js";

function makeValidMinimalPng(width = 640, height = 360): Buffer {
  const buf = Buffer.alloc(32);
  // PNG magic signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR chunk length (13) + "IHDR"
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

const fakeAuth: IUserAuthVerifier = {
  async verifyAccessToken(t) {
    if (t === "tok-a") return { userId: "user-a" };
    if (t === "tok-b") return { userId: "user-b" };
    return null;
  },
};

describe("M5 End-to-End Screenshot Integration (Discord -> Backend -> WSS -> HTTPS PNG -> Attachment)", () => {
  it("dispatches capture.request over WSS, validates PNG upload, returns ephemeral attachment, and rejects replay & spoofing", async () => {
    const deviceRepo = new InMemoryDeviceRepository();
    const discordRepo = new InMemoryDiscordRepository();
    const captureRepo = new InMemoryScreenshotRequestRepository();

    const guildId = "111111111111111111";
    const channelId = "222222222222222222";
    const discordUserA = "444444444444444444";

    discordRepo.registerDiscordUser(discordUserA, "user-a");
    await discordRepo.authorizeGuildChannel("user-a", guildId, "Test Guild", channelId);

    const { app, deviceHub, captureCoordinator } = await buildServer({
      config: { ...loadServerConfig({}), port: 0, host: "127.0.0.1", captureRequestTtlSeconds: 10 },
      repo: deviceRepo,
      discordRepo,
      captureRepo,
      authVerifier: fakeAuth,
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });

    try {
      // Pair User A's desktop
      const { code: codeA } = (
        await app.inject({
          method: "POST",
          url: "/api/v1/pairing-codes",
          headers: { authorization: "Bearer tok-a" },
        })
      ).json<{ code: string }>();
      const deviceA = (
        await app.inject({
          method: "POST",
          url: "/api/v1/devices/pair",
          payload: { code: codeA, deviceName: "USER-A-PC", clientVersion: "0.1.0-m5" },
        })
      ).json<{ deviceId: string; deviceToken: string }>();

      // Pair User B's desktop (to verify cross-device upload spoofing is blocked)
      const { code: codeB } = (
        await app.inject({
          method: "POST",
          url: "/api/v1/pairing-codes",
          headers: { authorization: "Bearer tok-b" },
        })
      ).json<{ code: string }>();
      const deviceB = (
        await app.inject({
          method: "POST",
          url: "/api/v1/devices/pair",
          payload: { code: codeB, deviceName: "USER-B-PC", clientVersion: "0.1.0-m5" },
        })
      ).json<{ deviceId: string; deviceToken: string }>();

      // Connect User A's desktop over WSS and send heartbeat (consent ON, saved region true)
      const ws = new WebSocket(address.replace("http://", "ws://") + "/ws/device", {
        headers: { authorization: `Bearer ${deviceA.deviceToken}` },
      });
      await new Promise<void>((resolve, reject) => {
        ws.once("open", () => resolve());
        ws.once("error", reject);
      });

      const ackPromise = new Promise<void>((resolve) => ws.once("message", () => resolve()));
      ws.send(
        JSON.stringify({
          type: "device.heartbeat",
          version: WS_PROTOCOL_VERSION,
          clientVersion: "0.1.0-m5",
          remoteScreenshotsEnabled: true,
          hasSavedRegion: true,
          sentAt: new Date().toISOString(),
        }),
      );
      await ackPromise;

      const handler = new DiscordCommandHandler({
        discordRepo,
        deviceRepo,
        isDeviceOnline: (id) => deviceHub.isDeviceConnected(id),
        rateLimiter: new SlidingWindowRateLimiter(5, 60_000),
        onAuthorizedScreenshot: (dispatch) => captureCoordinator.executeCapture(dispatch),
      });

      // Listen for capture.request on desktop WSS
      const captureMsgPromise = new Promise<CaptureRequestMessage>((resolve) => {
        ws.once("message", (data) => resolve(JSON.parse(data.toString("utf8"))));
      });

      // Trigger /screenshot from Discord
      const commandPromise = handler.handleScreenshot({
        discordUserId: discordUserA,
        guildId,
        channelId,
      });

      const captureReq = await captureMsgPromise;
      expect(captureReq.type).toBe("capture.request");
      expect(captureReq.region).toBe("saved");

      // Desktop sends capture.started
      ws.send(
        JSON.stringify({
          type: "capture.started",
          version: WS_PROTOCOL_VERSION,
          requestId: captureReq.requestId,
        }),
      );

      const png = makeValidMinimalPng(800, 600);

      // Cross-device spoofing attempt by Device B must be rejected with 403
      const spoofRes = await app.inject({
        method: "POST",
        url: `/api/v1/captures/${captureReq.requestId}/upload`,
        headers: {
          authorization: `Bearer ${deviceB.deviceToken}`,
          "content-type": "image/png",
        },
        payload: png,
      });
      expect(spoofRes.statusCode).toBe(403);

      // Invalid non-PNG upload by Device A must be rejected with 400
      const badPngRes = await app.inject({
        method: "POST",
        url: `/api/v1/captures/${captureReq.requestId}/upload`,
        headers: {
          authorization: `Bearer ${deviceA.deviceToken}`,
          "content-type": "image/png",
        },
        payload: Buffer.from("not-a-valid-png-file"),
      });
      expect(badPngRes.statusCode).toBe(400);

      // Valid PNG upload by owning Device A succeeds
      const uploadRes = await app.inject({
        method: "POST",
        url: `/api/v1/captures/${captureReq.requestId}/upload`,
        headers: {
          authorization: `Bearer ${deviceA.deviceToken}`,
          "content-type": "image/png",
        },
        payload: png,
      });
      expect(uploadRes.statusCode).toBe(200);

      // Discord command resolves with ephemeral PNG attachment
      const response = await commandPromise;
      expect(response.ephemeral).toBe(true);
      expect(response.errorCode).toBeUndefined();
      expect(response.attachment).toBeDefined();
      expect(response.attachment!.buffer.equals(png)).toBe(true);
      expect(response.content).toContain("800×600 px");

      // Duplicate/replay upload for the same requestId must be rejected with 404
      const replayRes = await app.inject({
        method: "POST",
        url: `/api/v1/captures/${captureReq.requestId}/upload`,
        headers: {
          authorization: `Bearer ${deviceA.deviceToken}`,
          "content-type": "image/png",
        },
        payload: png,
      });
      expect(replayRes.statusCode).toBe(404);

      ws.close();
    } finally {
      await app.close();
    }
  });

  it("handles desktop PERMISSION_DISABLED failure cleanly without attachment", async () => {
    const deviceRepo = new InMemoryDeviceRepository();
    const discordRepo = new InMemoryDiscordRepository();
    const captureRepo = new InMemoryScreenshotRequestRepository();

    const guildId = "111111111111111111";
    const channelId = "222222222222222222";
    const discordUserA = "444444444444444444";

    discordRepo.registerDiscordUser(discordUserA, "user-a");
    await discordRepo.authorizeGuildChannel("user-a", guildId, "Test Guild", channelId);

    const { app, deviceHub, captureCoordinator } = await buildServer({
      config: { ...loadServerConfig({}), port: 0, host: "127.0.0.1", captureRequestTtlSeconds: 10 },
      repo: deviceRepo,
      discordRepo,
      captureRepo,
      authVerifier: fakeAuth,
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });

    try {
      const { code } = (
        await app.inject({
          method: "POST",
          url: "/api/v1/pairing-codes",
          headers: { authorization: "Bearer tok-a" },
        })
      ).json<{ code: string }>();
      const device = (
        await app.inject({
          method: "POST",
          url: "/api/v1/devices/pair",
          payload: { code, deviceName: "CONSENT-PC", clientVersion: "0.1.0-m5" },
        })
      ).json<{ deviceId: string; deviceToken: string }>();

      const ws = new WebSocket(address.replace("http://", "ws://") + "/ws/device", {
        headers: { authorization: `Bearer ${device.deviceToken}` },
      });
      await new Promise<void>((resolve) => ws.once("open", () => resolve()));

      const ackPromise = new Promise<void>((resolve) => ws.once("message", () => resolve()));
      ws.send(
        JSON.stringify({
          type: "device.heartbeat",
          version: WS_PROTOCOL_VERSION,
          clientVersion: "0.1.0-m5",
          remoteScreenshotsEnabled: true,
          hasSavedRegion: true,
          sentAt: new Date().toISOString(),
        }),
      );
      await ackPromise;

      const handler = new DiscordCommandHandler({
        discordRepo,
        deviceRepo,
        isDeviceOnline: (id) => deviceHub.isDeviceConnected(id),
        rateLimiter: new SlidingWindowRateLimiter(5, 60_000),
        onAuthorizedScreenshot: (dispatch) => captureCoordinator.executeCapture(dispatch),
      });

      const captureMsgPromise = new Promise<CaptureRequestMessage>((resolve) => {
        ws.once("message", (data) => resolve(JSON.parse(data.toString("utf8"))));
      });

      const commandPromise = handler.handleScreenshot({
        discordUserId: discordUserA,
        guildId,
        channelId,
      });

      const req = await captureMsgPromise;
      ws.send(
        JSON.stringify({
          type: "capture.failed",
          version: WS_PROTOCOL_VERSION,
          requestId: req.requestId,
          code: "PERMISSION_DISABLED",
          message: "Remote screenshots are disabled on this PC.",
        }),
      );

      const res = await commandPromise;
      expect(res.errorCode).toBe("PERMISSION_DISABLED");
      expect(res.attachment).toBeUndefined();

      ws.close();
    } finally {
      await app.close();
    }
  });
});
