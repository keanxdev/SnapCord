import type {
  CompleteCaptureRequest,
  CreateCaptureUploadUrlResponse,
  CreatePairingCodeResponse,
  DeviceHeartbeatRequest,
  DeviceHeartbeatResponse,
  DevicePollResponse,
  FailCaptureRequest,
  RedeemPairingCodeRequest,
  RedeemPairingCodeResponse,
} from "@snapcord/contracts";
import type { ServerlessConfig } from "./config.js";
import {
  generateDeviceToken,
  generatePairingCode,
  hashSecret,
  normalizePairingCode,
} from "./crypto.js";
import type { DiscordRestClient } from "./discordRest.js";
import { SCREENSHOT_LIMITS, validatePngBuffer } from "./pngValidator.js";
import type { DeviceRecord, ServerlessStore } from "./store.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function apiError(code: string, message: string, status: number): Response {
  return json({ error: { code, message } }, status);
}

function readBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const token = auth.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    const text = await request.text();
    if (!text.trim()) return {} as T;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function requireUser(
  request: Request,
  store: ServerlessStore,
): Promise<{ userId: string } | Response> {
  const token = readBearerToken(request);
  if (!token) {
    return apiError("UNAUTHORIZED", "Missing Bearer access token.", 401);
  }
  const user = await store.verifyUserAccessToken(token);
  if (!user) {
    return apiError("UNAUTHORIZED", "Invalid or expired user session.", 401);
  }
  return user;
}

async function requireDevice(
  request: Request,
  store: ServerlessStore,
): Promise<DeviceRecord | Response> {
  const token = readBearerToken(request);
  if (!token) {
    return apiError("UNAUTHORIZED", "Missing Bearer device token.", 401);
  }
  const device = await store.getDeviceByTokenHash(hashSecret(token));
  if (!device || device.status === "revoked") {
    return apiError("UNAUTHORIZED", "Device token is invalid or revoked.", 401);
  }
  return device;
}

function parseBoolHeader(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  if (value.toLowerCase() === "true") return true;
  if (value.toLowerCase() === "false") return false;
  return undefined;
}

export async function handleV1Request(
  request: Request,
  config: ServerlessConfig,
  store: ServerlessStore,
  discordRest: DiscordRestClient,
): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  // Normalize path relative to /api/v1 (supports both direct paths and Vercel ?__path= rewrite)
  const rawPathname = url.pathname.replace(/^\/api\/v1/, "") || "/";
  const rewrittenPath = url.searchParams.get("__path");
  const pathname =
    (rawPathname === "/" || rawPathname === "/index") && rewrittenPath
      ? `/${rewrittenPath.replace(/^\/+/, "")}`
      : rawPathname;

  if (method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  try {
    // GET /api/v1/health
    if (method === "GET" && pathname === "/health") {
      return json({
        status: "ok",
        version: "1.0.0",
        architecture: "vercel-serverless-polling",
        timestamp: new Date().toISOString(),
      });
    }

    // POST /api/v1/pairing-codes
    if (method === "POST" && pathname === "/pairing-codes") {
      const auth = await requireUser(request, store);
      if (auth instanceof Response) return auth;

      const code = generatePairingCode();
      const expiresAt = new Date(Date.now() + config.pairingCodeTtlSeconds * 1000).toISOString();
      await store.createPairingCode(auth.userId, hashSecret(normalizePairingCode(code)), expiresAt);

      const res: CreatePairingCodeResponse = { code, expiresAt };
      return json(res, 201);
    }

    // POST /api/v1/devices/pair
    if (method === "POST" && pathname === "/devices/pair") {
      const body = await readJsonBody<Partial<RedeemPairingCodeRequest>>(request);
      if (!body || !body.code || !body.deviceName) {
        return apiError("INVALID_REQUEST", "Pairing code and deviceName are required.", 400);
      }

      const normalizedCode = normalizePairingCode(body.code);
      if (normalizedCode.length < 6 || normalizedCode.length > 32) {
        return apiError("INVALID_PAIRING_CODE", "Pairing code format is invalid.", 400);
      }

      const deviceToken = generateDeviceToken();
      const redeemed = await store.redeemPairingCode(
        hashSecret(normalizedCode),
        body.deviceName.trim().slice(0, 100),
        (body.clientVersion ?? "1.0.0").trim().slice(0, 32),
        hashSecret(deviceToken),
      );

      if (!redeemed) {
        return apiError("INVALID_PAIRING_CODE", "Pairing code is invalid, already used, or expired.", 401);
      }

      const res: RedeemPairingCodeResponse = {
        deviceId: redeemed.deviceId,
        deviceToken,
        deviceName: redeemed.deviceName,
      };
      return json(res, 201);
    }

    // GET /api/v1/devices
    if (method === "GET" && pathname === "/devices") {
      const auth = await requireUser(request, store);
      if (auth instanceof Response) return auth;
      const devices = await store.listDevices(auth.userId);
      return json({ devices });
    }

    // POST /api/v1/devices/heartbeat
    if (method === "POST" && pathname === "/devices/heartbeat") {
      const device = await requireDevice(request, store);
      if (device instanceof Response) return device;

      const body = await readJsonBody<Partial<DeviceHeartbeatRequest>>(request);
      if (!body) {
        return apiError("INVALID_REQUEST", "Malformed JSON body.", 400);
      }

      await store.updateDeviceHeartbeat(device.id, {
        clientVersion: typeof body.clientVersion === "string" ? body.clientVersion.slice(0, 32) : undefined,
        remoteScreenshotsEnabled:
          typeof body.remoteScreenshotsEnabled === "boolean"
            ? body.remoteScreenshotsEnabled
            : undefined,
        hasSavedRegion:
          typeof body.hasSavedRegion === "boolean" ? body.hasSavedRegion : undefined,
      });

      const res: DeviceHeartbeatResponse = {
        serverTime: new Date().toISOString(),
        nextPollMs: config.pollIntervalMs,
      };
      return json(res);
    }

    // GET /api/v1/devices/poll
    if (method === "GET" && pathname === "/devices/poll") {
      const device = await requireDevice(request, store);
      if (device instanceof Response) return device;

      const clientVersion = request.headers.get("x-snapcord-client-version")?.trim().slice(0, 32);
      const remoteEnabled = parseBoolHeader(request.headers.get("x-snapcord-remote-enabled"));
      const hasSavedRegion = parseBoolHeader(request.headers.get("x-snapcord-has-region"));

      await store.updateDeviceHeartbeat(device.id, {
        clientVersion: clientVersion || undefined,
        remoteScreenshotsEnabled: remoteEnabled,
        hasSavedRegion,
      });

      const pending = await store.claimNextPendingRequest(device.id);
      const res: DevicePollResponse = {
        serverTime: new Date().toISOString(),
        nextPollMs: config.pollIntervalMs,
        pendingRequest: pending
          ? {
              requestId: pending.id,
              region: "saved",
              expiresAt: pending.expiresAt,
            }
          : null,
      };
      return json(res);
    }

    // POST /api/v1/devices/:deviceId/revoke
    const revokeMatch = /^\/devices\/([^/]+)\/revoke$/.exec(pathname);
    if (method === "POST" && revokeMatch) {
      const auth = await requireUser(request, store);
      if (auth instanceof Response) return auth;
      const deviceId = decodeURIComponent(revokeMatch[1]!);
      const device = await store.revokeDevice(auth.userId, deviceId);
      if (!device) return apiError("NOT_FOUND", "Device not found.", 404);
      return json({ device });
    }

    // POST /api/v1/devices/:deviceId/rotate-token
    const rotateMatch = /^\/devices\/([^/]+)\/rotate-token$/.exec(pathname);
    if (method === "POST" && rotateMatch) {
      const auth = await requireUser(request, store);
      if (auth instanceof Response) return auth;
      const deviceId = decodeURIComponent(rotateMatch[1]!);
      const newToken = generateDeviceToken();
      const device = await store.rotateDeviceToken(auth.userId, deviceId, hashSecret(newToken));
      if (!device) return apiError("NOT_FOUND", "Device not found or already revoked.", 404);
      return json({ device, deviceToken: newToken });
    }

    // GET /api/v1/discord/guilds
    if (method === "GET" && pathname === "/discord/guilds") {
      const auth = await requireUser(request, store);
      if (auth instanceof Response) return auth;
      const guilds = await store.listAuthorizedGuilds(auth.userId);
      return json({ guilds });
    }

    // DELETE /api/v1/discord/guilds/:guildId/channels/:channelId
    const removeChannelMatch = /^\/discord\/guilds\/([^/]+)\/channels\/([^/]+)$/.exec(pathname);
    if (method === "DELETE" && removeChannelMatch) {
      const auth = await requireUser(request, store);
      if (auth instanceof Response) return auth;
      const guildId = decodeURIComponent(removeChannelMatch[1]!);
      const channelId = decodeURIComponent(removeChannelMatch[2]!);
      await store.removeAuthorizedChannel(auth.userId, guildId, channelId);
      return json({ removed: true });
    }

    // PUT & DELETE /api/v1/discord/guilds/:guildId
    const guildMatch = /^\/discord\/guilds\/([^/]+)$/.exec(pathname);
    if (guildMatch) {
      const auth = await requireUser(request, store);
      if (auth instanceof Response) return auth;
      const guildId = decodeURIComponent(guildMatch[1]!);

      if (method === "PUT") {
        const body = await readJsonBody<{ channelId?: string; guildName?: string }>(request);
        if (!body?.channelId || !/^\d{15,25}$/.test(guildId) || !/^\d{15,25}$/.test(body.channelId)) {
          return apiError("INVALID_REQUEST", "Valid numeric Discord guildId and channelId are required.", 400);
        }
        const guild = await store.upsertAuthorizedChannel(
          auth.userId,
          guildId,
          body.channelId,
          body.guildName?.trim().slice(0, 100),
        );
        return json({ guild });
      }

      if (method === "DELETE") {
        await store.removeAuthorizedGuild(auth.userId, guildId);
        return json({ removed: true });
      }
    }

    // POST /api/v1/captures/:requestId/upload-url
    const uploadUrlMatch = /^\/captures\/([^/]+)\/upload-url$/.exec(pathname);
    if (method === "POST" && uploadUrlMatch) {
      const device = await requireDevice(request, store);
      if (device instanceof Response) return device;
      const requestId = decodeURIComponent(uploadUrlMatch[1]!);

      const reqRecord = await store.getScreenshotRequestById(requestId);
      if (!reqRecord) {
        return apiError("NOT_FOUND", "Screenshot request not found.", 404);
      }
      if (reqRecord.deviceId !== device.id || reqRecord.userId !== device.userId) {
        return apiError("FORBIDDEN", "Screenshot request does not belong to this device.", 403);
      }
      if (reqRecord.status !== "capturing" && reqRecord.status !== "pending") {
        return apiError("CONFLICT", `Screenshot request is already ${reqRecord.status}.`, 409);
      }
      if (Date.parse(reqRecord.expiresAt) <= Date.now()) {
        await store.failScreenshotRequest(requestId, "REQUEST_EXPIRED", "expired");
        return apiError("REQUEST_EXPIRED", "Screenshot request has expired.", 410);
      }

      const storagePath = `${reqRecord.userId}/${reqRecord.id}.png`;
      const { signedUrl } = await store.createSignedUploadUrl(storagePath);
      await store.setScreenshotStoragePath(reqRecord.id, storagePath);

      const res: CreateCaptureUploadUrlResponse = {
        requestId: reqRecord.id,
        uploadUrl: signedUrl,
        storagePath,
        expiresAt: reqRecord.expiresAt,
        maxBytes: SCREENSHOT_LIMITS.MAX_UPLOAD_BYTES,
      };
      return json(res);
    }

    // POST /api/v1/captures/:requestId/complete
    const completeMatch = /^\/captures\/([^/]+)\/complete$/.exec(pathname);
    if (method === "POST" && completeMatch) {
      const device = await requireDevice(request, store);
      if (device instanceof Response) return device;
      const requestId = decodeURIComponent(completeMatch[1]!);

      const body = await readJsonBody<Partial<CompleteCaptureRequest>>(request);
      if (!body || body.mimeType !== "image/png") {
        return apiError("INVALID_REQUEST", "Expected mimeType 'image/png'.", 400);
      }

      const reqRecord = await store.getScreenshotRequestById(requestId);
      if (!reqRecord) {
        return apiError("NOT_FOUND", "Screenshot request not found.", 404);
      }
      if (reqRecord.deviceId !== device.id || reqRecord.userId !== device.userId) {
        return apiError("FORBIDDEN", "Screenshot request does not belong to this device.", 403);
      }
      if (reqRecord.status !== "capturing") {
        return apiError("CONFLICT", `Screenshot request cannot be completed from status '${reqRecord.status}'.`, 409);
      }
      if (Date.parse(reqRecord.expiresAt) <= Date.now()) {
        if (reqRecord.storageObjectPath) {
          await store.deleteTemporaryScreenshot(reqRecord.storageObjectPath).catch(() => {});
        }
        await store.failScreenshotRequest(requestId, "REQUEST_EXPIRED", "expired");
        return apiError("REQUEST_EXPIRED", "Screenshot request has expired.", 410);
      }
      if (!reqRecord.storageObjectPath) {
        return apiError("INVALID_REQUEST", "No temporary upload was authorized for this request.", 400);
      }

      const storagePath = reqRecord.storageObjectPath;
      try {
        const pngBuffer = await store.downloadTemporaryScreenshot(storagePath);
        const validation = validatePngBuffer(pngBuffer);
        if (validation.valid === false) {
          const invalidReason = validation.reason;
          await store.failScreenshotRequest(requestId, "INVALID_PNG", "failed");
          if (reqRecord.interactionToken && config.discordClientId) {
            await discordRest
              .editOriginalMessage(
                config.discordClientId,
                reqRecord.interactionToken,
                `Screenshot failed validation: ${invalidReason}`,
              )
              .catch(() => {});
          }
          return apiError("INVALID_PNG", invalidReason, 400);
        }

        if (reqRecord.interactionToken && config.discordClientId) {
          await discordRest.sendScreenshotAttachment(
            config.discordClientId,
            reqRecord.interactionToken,
            pngBuffer,
            `Screenshot captured from **${device.deviceName}** (${validation.width}×${validation.height}).`,
          );
        }

        await store.completeScreenshotRequest(requestId);
        return json({
          requestId,
          status: "completed",
          width: validation.width,
          height: validation.height,
        });
      } finally {
        // Always clean up temporary private Storage object immediately after delivery or failure.
        await store.deleteTemporaryScreenshot(storagePath).catch((err) => {
          console.error("Failed to delete temporary screenshot object:", err);
        });
      }
    }

    // POST /api/v1/captures/:requestId/fail
    const failMatch = /^\/captures\/([^/]+)\/fail$/.exec(pathname);
    if (method === "POST" && failMatch) {
      const device = await requireDevice(request, store);
      if (device instanceof Response) return device;
      const requestId = decodeURIComponent(failMatch[1]!);

      const body = await readJsonBody<Partial<FailCaptureRequest>>(request);
      const code = body?.code ?? "CAPTURE_FAILED";
      const message = (body?.message ?? "Desktop capture failed.").slice(0, 300);

      const reqRecord = await store.getScreenshotRequestById(requestId);
      if (!reqRecord) {
        return apiError("NOT_FOUND", "Screenshot request not found.", 404);
      }
      if (reqRecord.deviceId !== device.id || reqRecord.userId !== device.userId) {
        return apiError("FORBIDDEN", "Screenshot request does not belong to this device.", 403);
      }
      if (reqRecord.status === "completed" || reqRecord.status === "failed" || reqRecord.status === "expired") {
        return apiError("CONFLICT", `Screenshot request is already ${reqRecord.status}.`, 409);
      }

      if (reqRecord.storageObjectPath) {
        await store.deleteTemporaryScreenshot(reqRecord.storageObjectPath).catch(() => {});
      }

      await store.failScreenshotRequest(
        requestId,
        code,
        code === "REQUEST_EXPIRED" ? "expired" : "failed",
      );

      if (reqRecord.interactionToken && config.discordClientId) {
        await discordRest
          .editOriginalMessage(
            config.discordClientId,
            reqRecord.interactionToken,
            `Screenshot could not be captured (\`${code}\`): ${message}`,
          )
          .catch((err) => {
            console.error("Failed to send Discord error follow-up:", err);
          });
      }

      return json({ requestId, status: "failed", code });
    }

    return apiError("NOT_FOUND", `Route not found: ${method} /api/v1${pathname}`, 404);
  } catch (err) {
    console.error("Unhandled SnapCord API error:", err);
    return apiError("INTERNAL_ERROR", "An internal server error occurred.", 500);
  }
}
