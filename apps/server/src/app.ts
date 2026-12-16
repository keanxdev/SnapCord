import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import { z } from "zod";
import type {
  CreatePairingCodeResponse,
  RedeemPairingCodeResponse,
} from "@snapcord/contracts";
import type { ServerConfig } from "./config.js";
import {
  generateDeviceToken,
  generatePairingCode,
  hashSecret,
  normalizePairingCode,
} from "./crypto/tokens.js";
import type { IUserAuthVerifier } from "./auth/userAuth.js";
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
  authVerifier: IUserAuthVerifier;
}

export interface BuiltServer {
  app: FastifyInstance;
  deviceHub: DeviceHub;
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

  const deviceHub = new DeviceHub(
    deps.repo,
    deps.config.heartbeatTimeoutSeconds * 1000,
  );
  deviceHub.start();

  app.server.on("upgrade", (req, socket, head) => {
    void deviceHub.handleUpgrade(req, socket, head);
  });

  app.addHook("onClose", async () => {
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
    version: "0.1.0-m3",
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

  return { app, deviceHub };
}
