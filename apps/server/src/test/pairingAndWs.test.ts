import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { WS_PROTOCOL_VERSION, type DeviceHeartbeatAckMessage } from "@snapcord/contracts";
import { buildServer } from "../app.js";
import type { IUserAuthVerifier } from "../auth/userAuth.js";
import { loadServerConfig } from "../config.js";
import { InMemoryDeviceRepository } from "../store/deviceStore.js";

class FakeUserAuthVerifier implements IUserAuthVerifier {
  async verifyAccessToken(token: string) {
    if (token === "token-user-a") return { userId: "user-a" };
    if (token === "token-user-b") return { userId: "user-b" };
    return null;
  }
}

async function startTestServer(ttlSeconds = 600) {
  const repo = new InMemoryDeviceRepository();
  const config = {
    ...loadServerConfig({}),
    port: 0,
    host: "127.0.0.1",
    pairingCodeTtlSeconds: ttlSeconds,
    heartbeatTimeoutSeconds: 60,
  };
  const { app, deviceHub } = await buildServer({
    config,
    repo,
    authVerifier: new FakeUserAuthVerifier(),
  });
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  return { app, deviceHub, repo, address };
}

describe("M3 Device Pairing, WSS Heartbeat, Revocation, and Isolation", () => {
  it("pairs a device with a single-use code, connects via WSS, exchanges heartbeats, and rejects reuse", async () => {
    const { app, address } = await startTestServer();
    try {
      // 1. User A generates a pairing code
      const createRes = await app.inject({
        method: "POST",
        url: "/api/v1/pairing-codes",
        headers: { authorization: "Bearer token-user-a" },
      });
      expect(createRes.statusCode).toBe(201);
      const { code } = createRes.json<{ code: string; expiresAt: string }>();
      expect(code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);

      // 2. Desktop redeems pairing code
      const pairRes = await app.inject({
        method: "POST",
        url: "/api/v1/devices/pair",
        payload: { code, deviceName: "KEAN-PC", clientVersion: "0.1.0-m3" },
      });
      expect(pairRes.statusCode).toBe(201);
      const paired = pairRes.json<{ deviceId: string; deviceToken: string; deviceName: string }>();
      expect(paired.deviceToken.startsWith("sc_dev_")).toBe(true);

      // 3. Reusing the same pairing code must fail
      const replayRes = await app.inject({
        method: "POST",
        url: "/api/v1/devices/pair",
        payload: { code, deviceName: "REPLAY-PC", clientVersion: "0.1.0-m3" },
      });
      expect(replayRes.statusCode).toBe(401);

      // 4. Connect desktop via authenticated WebSocket
      const wsUrl = address.replace("http://", "ws://") + "/ws/device";
      const ws = new WebSocket(wsUrl, {
        headers: { authorization: `Bearer ${paired.deviceToken}` },
      });

      await new Promise<void>((resolve, reject) => {
        ws.once("open", () => resolve());
        ws.once("error", reject);
      });

      // 5. Send heartbeat and await ack
      const ackPromise = new Promise<DeviceHeartbeatAckMessage>((resolve) => {
        ws.once("message", (data) => resolve(JSON.parse(data.toString("utf8"))));
      });
      ws.send(
        JSON.stringify({
          type: "device.heartbeat",
          version: WS_PROTOCOL_VERSION,
          clientVersion: "0.1.0-m3",
          remoteScreenshotsEnabled: false,
          hasSavedRegion: true,
          sentAt: new Date().toISOString(),
        }),
      );
      const ack = await ackPromise;
      expect(ack.type).toBe("device.heartbeat.ack");

      // 6. User A sees device as online; User B cannot see or revoke User A's device
      const listA = await app.inject({
        method: "GET",
        url: "/api/v1/devices",
        headers: { authorization: "Bearer token-user-a" },
      });
      const devicesA = listA.json<{ devices: Array<{ id: string; status: string; hasSavedRegion: boolean }> }>().devices;
      expect(devicesA).toHaveLength(1);
      expect(devicesA[0]!.status).toBe("online");
      expect(devicesA[0]!.hasSavedRegion).toBe(true);

      const listB = await app.inject({
        method: "GET",
        url: "/api/v1/devices",
        headers: { authorization: "Bearer token-user-b" },
      });
      expect(listB.json<{ devices: unknown[] }>().devices).toHaveLength(0);

      const crossRevoke = await app.inject({
        method: "POST",
        url: `/api/v1/devices/${paired.deviceId}/revoke`,
        headers: { authorization: "Bearer token-user-b" },
      });
      expect(crossRevoke.statusCode).toBe(404);

      // 7. User A revokes device -> active WSS disconnects & reconnect is rejected with 401
      const closePromise = new Promise<number>((resolve) => {
        ws.once("close", (closeCode) => resolve(closeCode));
      });
      const revokeRes = await app.inject({
        method: "POST",
        url: `/api/v1/devices/${paired.deviceId}/revoke`,
        headers: { authorization: "Bearer token-user-a" },
      });
      expect(revokeRes.statusCode).toBe(200);
      expect(await closePromise).toBe(4001);

      // Attempt reconnect with revoked token -> rejected
      const rejected = await new Promise<boolean>((resolve) => {
        const ws2 = new WebSocket(wsUrl, {
          headers: { authorization: `Bearer ${paired.deviceToken}` },
        });
        ws2.once("unexpected-response", (_req, res) => {
          resolve(res.statusCode === 401);
        });
        ws2.once("open", () => {
          ws2.close();
          resolve(false);
        });
      });
      expect(rejected).toBe(true);
    } finally {
      await app.close();
    }
  });

  it("rotates device token and invalidates the old credential", async () => {
    const { app, address } = await startTestServer();
    try {
      const { code } = (
        await app.inject({
          method: "POST",
          url: "/api/v1/pairing-codes",
          headers: { authorization: "Bearer token-user-a" },
        })
      ).json<{ code: string }>();

      const paired = (
        await app.inject({
          method: "POST",
          url: "/api/v1/devices/pair",
          payload: { code, deviceName: "ROTATE-PC", clientVersion: "0.1.0-m3" },
        })
      ).json<{ deviceId: string; deviceToken: string }>();

      const rotated = (
        await app.inject({
          method: "POST",
          url: `/api/v1/devices/${paired.deviceId}/rotate-token`,
          headers: { authorization: "Bearer token-user-a" },
        })
      ).json<{ deviceToken: string }>();

      expect(rotated.deviceToken).not.toBe(paired.deviceToken);

      const wsUrl = address.replace("http://", "ws://") + "/ws/device";

      // Old token rejected
      const oldRejected = await new Promise<boolean>((resolve) => {
        const ws = new WebSocket(wsUrl, {
          headers: { authorization: `Bearer ${paired.deviceToken}` },
        });
        ws.once("unexpected-response", (_req, res) => resolve(res.statusCode === 401));
        ws.once("open", () => {
          ws.close();
          resolve(false);
        });
      });
      expect(oldRejected).toBe(true);

      // New token accepted
      const newAccepted = await new Promise<boolean>((resolve) => {
        const ws = new WebSocket(wsUrl, {
          headers: { authorization: `Bearer ${rotated.deviceToken}` },
        });
        ws.once("open", () => {
          ws.close();
          resolve(true);
        });
        ws.once("error", () => resolve(false));
      });
      expect(newAccepted).toBe(true);
    } finally {
      await app.close();
    }
  });
});
