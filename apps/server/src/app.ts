import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import { z } from "zod";
import {
  SCREENSHOT_LIMITS,
  type CreatePairingCodeResponse,
  type RedeemPairingCodeResponse,
} from "@snapcord/contracts";
import type { ServerConfig } from "./config.js";
import {
  generateDeviceToken,
  generatePairingCode,
  hashSecret,
  normalizePairingCode,
} from "./crypto/tokens.js";
import type { IUserAuthVerifier } from "./auth/userAuth.js";
import { CaptureCoordinator } from "./capture/captureCoordinator.js";
import {
  InMemoryScreenshotRequestRepository,
  type IScreenshotRequestRepository,
} from "./store/captureStore.js";
import { toDeviceSummary, type IDeviceRepository } from "./store/deviceStore.js";
import {
  InMemoryDiscordRepository,
  type IDiscordRepository,
} from "./store/discordStore.js";
import { DeviceHub } from "./ws/deviceHub.js";

const RedeemPairingBodySchema = z.object({
  code: z.string().min(4).max(32),
  deviceName: z.string().trim().min(1).max(100),
  clientVersion: z.string().trim().min(1).max(32),
});

const AuthorizeGuildBodySchema = z.object({
  guildName: z.string().trim().max(100).optional(),
  channelId: z.string().trim().regex(/^\d{15,22}$/, "Invalid Discord channel snowflake ID"),
});

const SnowflakeParamSchema = z.string().trim().regex(/^\d{15,22}$/, "Invalid Discord snowflake ID");

export interface ServerDependencies {
  config: ServerConfig;
  repo: IDeviceRepository;
  discordRepo?: IDiscordRepository;
  captureRepo?: IScreenshotRequestRepository;
  authVerifier: IUserAuthVerifier;
}

export interface BuiltServer {
  app: FastifyInstance;
  deviceHub: DeviceHub;
  captureCoordinator: CaptureCoordinator;
}

function extractBearerToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

export async function buildServer(deps: ServerDependencies): Promise<BuiltServer> {
  const app = Fastify({
    logger: false,
  });

  await app.register(cors, {
    origin: deps.config.corsOrigin,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
  });

  const discordRepo = deps.discordRepo ?? new InMemoryDiscordRepository();
  const captureRepo = deps.captureRepo ?? new InMemoryScreenshotRequestRepository();

  const deviceHub = new DeviceHub(
    deps.repo,
    deps.config.heartbeatTimeoutSeconds * 1000,
  );
  const captureCoordinator = new CaptureCoordinator(
    captureRepo,
    (deviceId, msg) => deviceHub.sendToDevice(deviceId, msg),
    deps.config.captureRequestTtlSeconds * 1000,
  );
  deviceHub.setCaptureEventSink(captureCoordinator);
  deviceHub.start();

  // Accept raw PNG uploads up to MAX_UPLOAD_BYTES
  app.addContentTypeParser(
    "image/png",
    { parseAs: "buffer", bodyLimit: SCREENSHOT_LIMITS.MAX_UPLOAD_BYTES + 1024 },
    (_req, body, done) => {
      done(null, body);
    },
  );

  app.server.on("upgrade", (req, socket, head) => {
    void deviceHub.handleUpgrade(req, socket, head);
  });

  app.addHook("onClose", async () => {
    captureCoordinator.dispose();
    await deviceHub.stop();
  });

  async function requireUser(
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<string | null> {
    const token = extractBearerToken(req);
    if (!token) {
      await reply.code(401).send({
        error: { code: "UNAUTHORIZED", message: "Missing bearer access token." },
      });
      return null;
    }

    const verified = await deps.authVerifier.verifyAccessToken(token);
    if (!verified) {
      await reply.code(401).send({
        error: { code: "UNAUTHORIZED", message: "Invalid or expired user session." },
      });
      return null;
    }

    return verified.userId;
  }

  app.get("/api/v1/health", async () => ({
    status: "ok",
    service: "snapcord-server",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  }));

  // 1. Generate single-use expiring pairing code (User Session Auth)
  app.post("/api/v1/pairing-codes", async (req, reply) => {
    const userId = await requireUser(req, reply);
    if (!userId) return;

    const code = generatePairingCode();
    const codeHash = hashSecret(normalizePairingCode(code));
    const expiresAt = new Date(
      Date.now() + deps.config.pairingCodeTtlSeconds * 1000,
    ).toISOString();

    await deps.repo.createPairingCode(userId, codeHash, expiresAt);

    const response: CreatePairingCodeResponse = { code, expiresAt };
    return reply.code(201).send(response);
  });

  // 2. Redeem pairing code from Windows Desktop client
  app.post("/api/v1/devices/pair", async (req, reply) => {
    const parsed = RedeemPairingBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: {
          code: "INVALID_REQUEST",
          message: "Pairing code, device name, and client version are required.",
        },
      });
    }

    const normalized = normalizePairingCode(parsed.data.code);
    const consumed = await deps.repo.consumePairingCode(
      hashSecret(normalized),
      new Date().toISOString(),
    );

    if (!consumed) {
      return reply.code(401).send({
        error: {
          code: "INVALID_PAIRING_CODE",
          message: "Pairing code is invalid, already used, or expired.",
        },
      });
    }

    const deviceToken = generateDeviceToken();
    const device = await deps.repo.createDevice({
      userId: consumed.userId,
      deviceName: parsed.data.deviceName,
      deviceTokenHash: hashSecret(deviceToken),
      clientVersion: parsed.data.clientVersion,
    });

    const response: RedeemPairingCodeResponse = {
      deviceId: device.id,
      deviceToken,
      deviceName: device.deviceName,
    };
    return reply.code(201).send(response);
  });

  // 3. List authenticated user's paired devices with real online/offline status
  app.get("/api/v1/devices", async (req, reply) => {
    const userId = await requireUser(req, reply);
    if (!userId) return;

    const devices = await deps.repo.listDevicesByUser(userId);
    const summaries = devices.map((d) => {
      const summary = toDeviceSummary(d);
      if (summary.status !== "revoked") {
        summary.status = deviceHub.isDeviceConnected(d.id) ? "online" : "offline";
      }
      return summary;
    });

    return reply.send({ devices: summaries });
  });

  // 4. Revoke a paired device (disconnects active WSS immediately)
  app.post<{ Params: { deviceId: string } }>(
    "/api/v1/devices/:deviceId/revoke",
    async (req, reply) => {
      const userId = await requireUser(req, reply);
      if (!userId) return;

      const revoked = await deps.repo.revokeDevice(userId, req.params.deviceId);
      if (!revoked) {
        return reply.code(404).send({
          error: { code: "DEVICE_NOT_FOUND", message: "Device not found for this account." },
        });
      }

      deviceHub.disconnectDevice(revoked.id, 4001, "Device revoked by user");
      return reply.send({ device: toDeviceSummary(revoked) });
    },
  );

  // 5. Rotate a device token (invalidates previous token immediately)
  app.post<{ Params: { deviceId: string } }>(
    "/api/v1/devices/:deviceId/rotate-token",
    async (req, reply) => {
      const userId = await requireUser(req, reply);
      if (!userId) return;

      const newToken = generateDeviceToken();
      const updated = await deps.repo.rotateDeviceToken(
        userId,
        req.params.deviceId,
        hashSecret(newToken),
      );

      if (!updated) {
        return reply.code(404).send({
          error: { code: "DEVICE_NOT_FOUND", message: "Active device not found for this account." },
        });
      }

      deviceHub.disconnectDevice(updated.id, 4003, "Device token rotated");
      return reply.send({
        deviceId: updated.id,
        deviceToken: newToken,
      });
    },
  );

  // 6. List user's authorized Discord guilds and channels (M4)
  app.get("/api/v1/discord/guilds", async (req, reply) => {
    const userId = await requireUser(req, reply);
    if (!userId) return;

    const guilds = await discordRepo.listAuthorizedGuilds(userId);
    return reply.send({ guilds });
  });

  // 7. Authorize a Discord server + channel for the authenticated user (M4)
  app.put<{ Params: { guildId: string } }>(
    "/api/v1/discord/guilds/:guildId",
    async (req, reply) => {
      const userId = await requireUser(req, reply);
      if (!userId) return;

      const guildCheck = SnowflakeParamSchema.safeParse(req.params.guildId);
      const bodyCheck = AuthorizeGuildBodySchema.safeParse(req.body);
      if (!guildCheck.success || !bodyCheck.success) {
        return reply.code(400).send({
          error: {
            code: "INVALID_REQUEST",
            message: "Valid numeric Discord Server ID and Channel ID are required.",
          },
        });
      }

      const guild = await discordRepo.authorizeGuildChannel(
        userId,
        guildCheck.data,
        bodyCheck.data.guildName ?? null,
        bodyCheck.data.channelId,
      );
      return reply.send({ guild });
    },
  );

  // 8. Remove an authorized Discord channel (M4)
  app.delete<{ Params: { guildId: string; channelId: string } }>(
    "/api/v1/discord/guilds/:guildId/channels/:channelId",
    async (req, reply) => {
      const userId = await requireUser(req, reply);
      if (!userId) return;

      const removed = await discordRepo.removeAuthorizedChannel(
        userId,
        req.params.guildId,
        req.params.channelId,
      );
      if (!removed) {
        return reply.code(404).send({
          error: { code: "CHANNEL_NOT_FOUND", message: "Authorized channel not found." },
        });
      }
      return reply.code(204).send();
    },
  );

  // 9. Authenticated PNG upload from Windows desktop client (M5)
  app.post<{ Params: { requestId: string } }>(
    "/api/v1/captures/:requestId/upload",
    async (req, reply) => {
      const token = extractBearerToken(req);
      if (!token) {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Missing device bearer token." },
        });
      }

      const device = await deps.repo.findDeviceByTokenHash(hashSecret(token));
      if (!device || device.status === "revoked") {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Invalid or revoked device token." },
        });
      }

      if (!Buffer.isBuffer(req.body)) {
        return reply.code(415).send({
          error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Expected Content-Type: image/png." },
        });
      }

      const outcome = await captureCoordinator.handleUpload(
        req.params.requestId,
        device.id,
        req.body,
      );

      if (!outcome.ok) {
        return reply.code(outcome.statusCode).send({
          error: { code: outcome.code, message: outcome.message },
        });
      }

      return reply.code(200).send({
        requestId: req.params.requestId,
        width: outcome.width,
        height: outcome.height,
        mimeType: "image/png",
      });
    },
  );

  // 10. Authenticated desktop HTTPS polling endpoint (compatible with PR #8 desktop client)
  app.get("/api/v1/devices/poll", async (req, reply) => {
    const token = extractBearerToken(req);
    if (!token) {
      return reply.code(401).send({
        error: { code: "UNAUTHORIZED", message: "Missing device bearer token." },
      });
    }

    const device = await deps.repo.findDeviceByTokenHash(hashSecret(token));
    if (!device || device.status === "revoked") {
      return reply.code(401).send({
        error: { code: "UNAUTHORIZED", message: "Invalid or revoked device token." },
      });
    }

    const nowIso = new Date().toISOString();
    const clientVersion = String(req.headers["x-snapcord-client-version"] ?? device.clientVersion ?? "1.0.0");
    const remoteEnabled = String(req.headers["x-snapcord-remote-enabled"] ?? "false").toLowerCase() === "true";
    const hasRegion = String(req.headers["x-snapcord-has-region"] ?? "false").toLowerCase() === "true";

    deviceHub.recordHttpPoll(device.id);
    await deps.repo.recordHeartbeat(device.id, {
      clientVersion,
      remoteScreenshotsEnabled: remoteEnabled,
      hasSavedRegion: hasRegion,
      heartbeatAt: nowIso,
    });

    const pendingMsg = deviceHub.claimPendingPollRequest(device.id);
    const pendingRequest =
      pendingMsg && pendingMsg.type === "capture.request"
        ? {
            requestId: pendingMsg.requestId,
            region: pendingMsg.region,
            expiresAt: pendingMsg.expiresAt,
          }
        : null;

    return reply.send({
      serverTime: nowIso,
      nextPollMs: 3000,
      pendingRequest,
    });
  });

  // 11. Short-lived signed upload URL for HTTPS-polling desktop clients
  app.post<{ Params: { requestId: string } }>(
    "/api/v1/captures/:requestId/upload-url",
    async (req, reply) => {
      const token = extractBearerToken(req);
      if (!token) {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Missing device bearer token." },
        });
      }

      const device = await deps.repo.findDeviceByTokenHash(hashSecret(token));
      if (!device || device.status === "revoked") {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Invalid or revoked device token." },
        });
      }

      const issued = captureCoordinator.issueUploadToken(req.params.requestId, device.id);
      if (!issued.ok) {
        return reply.code(issued.statusCode).send({
          error: { code: issued.code, message: issued.message },
        });
      }

      const protocol = req.protocol || "http";
      const host = req.headers.host || `localhost:${deps.config.port}`;
      const uploadUrl = `${protocol}://${host}/api/v1/captures/${encodeURIComponent(req.params.requestId)}/upload-put?token=${encodeURIComponent(issued.token)}`;

      return reply.send({
        requestId: req.params.requestId,
        uploadUrl,
        storagePath: `local/${req.params.requestId}.png`,
        maxBytes: SCREENSHOT_LIMITS.MAX_UPLOAD_BYTES,
      });
    },
  );

  // 12. Signed PUT upload target for HTTPS-polling desktop clients
  app.put<{ Params: { requestId: string }; Querystring: { token?: string } }>(
    "/api/v1/captures/:requestId/upload-put",
    async (req, reply) => {
      const uploadToken = req.query.token ?? "";
      if (!Buffer.isBuffer(req.body)) {
        return reply.code(415).send({
          error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Expected Content-Type: image/png." },
        });
      }

      const staged = captureCoordinator.stageUploadByToken(
        req.params.requestId,
        uploadToken,
        req.body,
      );
      if (!staged.ok) {
        return reply.code(staged.statusCode).send({
          error: { code: staged.code, message: staged.message },
        });
      }

      return reply.code(200).send({ ok: true });
    },
  );

  // 13. Complete staged PNG upload and deliver to Discord
  app.post<{ Params: { requestId: string } }>(
    "/api/v1/captures/:requestId/complete",
    async (req, reply) => {
      const token = extractBearerToken(req);
      if (!token) {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Missing device bearer token." },
        });
      }

      const device = await deps.repo.findDeviceByTokenHash(hashSecret(token));
      if (!device || device.status === "revoked") {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Invalid or revoked device token." },
        });
      }

      const outcome = await captureCoordinator.completeStagedUpload(req.params.requestId, device.id);
      if (!outcome.ok) {
        return reply.code(outcome.statusCode).send({
          error: { code: outcome.code, message: outcome.message },
        });
      }

      return reply.send({
        requestId: req.params.requestId,
        width: outcome.width,
        height: outcome.height,
        mimeType: "image/png",
      });
    },
  );

  // 14. Report desktop capture failure over HTTPS polling
  app.post<{ Params: { requestId: string }; Body: { code?: string; message?: string } }>(
    "/api/v1/captures/:requestId/fail",
    async (req, reply) => {
      const token = extractBearerToken(req);
      if (!token) {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Missing device bearer token." },
        });
      }

      const device = await deps.repo.findDeviceByTokenHash(hashSecret(token));
      if (!device || device.status === "revoked") {
        return reply.code(401).send({
          error: { code: "UNAUTHORIZED", message: "Invalid or revoked device token." },
        });
      }

      const code = (req.body?.code ?? "CAPTURE_FAILED") as
        | "PERMISSION_DISABLED"
        | "NO_REGION_SELECTED"
        | "MONITOR_UNAVAILABLE"
        | "CAPTURE_FAILED"
        | "UPLOAD_FAILED"
        | "REQUEST_EXPIRED"
        | "INVALID_REQUEST";
      const message = req.body?.message ?? "Capture failed on desktop client.";

      await captureCoordinator.handleCaptureFailed(req.params.requestId, device.id, code, message);
      return reply.code(200).send({ ok: true });
    },
  );

  return { app, deviceHub, captureCoordinator };
}
