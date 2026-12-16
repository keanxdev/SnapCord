import crypto from "node:crypto";
import {
  WS_PROTOCOL_VERSION,
  type CaptureFailureCode,
  type CaptureRequestMessage,
} from "@snapcord/contracts";
import type {
  AuthorizedScreenshotDispatch,
  CommandResponse,
} from "../discord/commandHandler.js";
import type { IScreenshotRequestRepository } from "../store/captureStore.js";
import { validatePngBuffer } from "./pngValidator.js";

interface PendingCapture {
  requestId: string;
  deviceId: string;
  deviceName: string;
  expiresAtMs: number;
  timer: NodeJS.Timeout;
  resolve: (response: CommandResponse) => void;
  uploadToken?: string;
  stagedPng?: Buffer;
}

export type UploadOutcome =
  | { ok: true; width: number; height: number }
  | { ok: false; statusCode: number; code: string; message: string };

/**
 * Coordinates end-to-end screenshot requests between Discord commands,
 * outbound desktop WebSockets, and authenticated HTTPS PNG uploads.
 *
 * Enforces single-use request IDs, strict device ownership, PNG validation,
 * bounded timeouts, and immediate memory cleanup after delivery.
 */
export class CaptureCoordinator {
  private readonly pending = new Map<string, PendingCapture>();

  constructor(
    private readonly captureRepo: IScreenshotRequestRepository,
    private readonly sendToDevice: (deviceId: string, msg: CaptureRequestMessage) => boolean,
    private readonly requestTimeoutMs: number,
  ) {}

  async executeCapture(dispatch: AuthorizedScreenshotDispatch): Promise<CommandResponse> {
    const expiresAtMs = Date.now() + this.requestTimeoutMs;
    const expiresAtIso = new Date(expiresAtMs).toISOString();

    const record = await this.captureRepo.createRequest({
      userId: dispatch.userId,
      deviceId: dispatch.device.id,
      discordUserId: dispatch.discordUserId,
      guildId: dispatch.guildId,
      channelId: dispatch.channelId,
      expiresAt: expiresAtIso,
    });

    const msg: CaptureRequestMessage = {
      type: "capture.request",
      version: WS_PROTOCOL_VERSION,
      requestId: record.id,
      region: "saved",
      expiresAt: expiresAtIso,
    };

    const sent = this.sendToDevice(dispatch.device.id, msg);
    if (!sent) {
      await this.captureRepo.markFailed(record.id, "Desktop disconnected before capture dispatch.");
      return {
        ephemeral: true,
        errorCode: "DEVICE_OFFLINE",
        content: "Your paired Windows PC went offline before receiving the screenshot request.",
      };
    }

    return new Promise<CommandResponse>((resolve) => {
      const timer = setTimeout(() => {
        const active = this.pending.get(record.id);
        if (!active) return;
        this.pending.delete(record.id);
        void this.captureRepo.markExpired(record.id);
        resolve({
          ephemeral: true,
          errorCode: "CAPTURE_FAILED",
          content:
            "The screenshot request timed out waiting for your Windows PC. Please ensure SnapCord is running and try again.",
        });
      }, this.requestTimeoutMs);
      timer.unref();

      this.pending.set(record.id, {
        requestId: record.id,
        deviceId: dispatch.device.id,
        deviceName: dispatch.device.deviceName,
        expiresAtMs,
        timer,
        resolve,
      });
    });
  }

  async handleCaptureStarted(requestId: string, deviceId: string): Promise<void> {
    const active = this.pending.get(requestId);
    if (!active || active.deviceId !== deviceId) return;
    await this.captureRepo.markCapturing(requestId);
  }

  async handleCaptureFailed(
    requestId: string,
    deviceId: string,
    code: CaptureFailureCode,
    message: string,
  ): Promise<void> {
    const active = this.pending.get(requestId);
    if (!active || active.deviceId !== deviceId) return;

    clearTimeout(active.timer);
    this.pending.delete(requestId);

    const safeReason = `${code}: ${message}`.slice(0, 250);
    await this.captureRepo.markFailed(requestId, safeReason);

    const friendly =
      code === "PERMISSION_DISABLED"
        ? "Remote screenshots are currently **OFF** on your Windows PC. Enable **Allow Remote Screenshots** in SnapCord and try again."
        : code === "NO_REGION_SELECTED"
          ? "No screenshot region is saved on your Windows PC. Select and save a region in SnapCord first."
          : `Screenshot capture failed on **${active.deviceName}**: ${message}`;

    active.resolve({
      ephemeral: true,
      errorCode:
        code === "PERMISSION_DISABLED"
          ? "PERMISSION_DISABLED"
          : code === "NO_REGION_SELECTED"
            ? "NO_REGION_SELECTED"
            : "CAPTURE_FAILED",
      content: friendly,
    });
  }

  async handleUpload(
    requestId: string,
    uploadingDeviceId: string,
    pngBuffer: Buffer,
  ): Promise<UploadOutcome> {
    const active = this.pending.get(requestId);
    if (!active) {
      return {
        ok: false,
        statusCode: 404,
        code: "REQUEST_NOT_FOUND",
        message: "Screenshot request does not exist, has already completed, or has expired.",
      };
    }

    if (active.deviceId !== uploadingDeviceId) {
      return {
        ok: false,
        statusCode: 403,
        code: "FORBIDDEN_DEVICE",
        message: "Authenticated device does not own this screenshot request.",
      };
    }

    if (Date.now() > active.expiresAtMs) {
      clearTimeout(active.timer);
      this.pending.delete(requestId);
      await this.captureRepo.markExpired(requestId);
      return {
        ok: false,
        statusCode: 410,
        code: "REQUEST_EXPIRED",
        message: "Screenshot request has expired.",
      };
    }

    const validation = validatePngBuffer(pngBuffer);
    if (!validation.valid) {
      return {
        ok: false,
        statusCode: 400,
        code: "INVALID_PNG",
        message: validation.reason,
      };
    }

    // Remove immediately from active map so duplicate/replay uploads are rejected
    clearTimeout(active.timer);
    this.pending.delete(requestId);

    const completedAt = new Date().toISOString();
    await this.captureRepo.markCompleted(requestId, completedAt);

    active.resolve({
      ephemeral: true,
      content: `Captured **${validation.width}×${validation.height} px** from **${active.deviceName}**.`,
      attachment: {
        filename: `snapcord-${requestId.slice(0, 8)}.png`,
        buffer: pngBuffer,
      },
    });

    return { ok: true, width: validation.width, height: validation.height };
  }

  issueUploadToken(
    requestId: string,
    deviceId: string,
  ): { ok: true; token: string } | { ok: false; statusCode: number; code: string; message: string } {
    const active = this.pending.get(requestId);
    if (!active) {
      return {
        ok: false,
        statusCode: 404,
        code: "REQUEST_NOT_FOUND",
        message: "Screenshot request does not exist or has expired.",
      };
    }
    if (active.deviceId !== deviceId) {
      return {
        ok: false,
        statusCode: 403,
        code: "FORBIDDEN_DEVICE",
        message: "Authenticated device does not own this screenshot request.",
      };
    }
    const token = crypto.randomBytes(24).toString("base64url");
    active.uploadToken = token;
    void this.captureRepo.markCapturing(requestId);
    return { ok: true, token };
  }

  stageUploadByToken(
    requestId: string,
    token: string,
    pngBuffer: Buffer,
  ): UploadOutcome {
    const active = this.pending.get(requestId);
    if (!active || !active.uploadToken || active.uploadToken !== token) {
      return {
        ok: false,
        statusCode: 401,
        code: "INVALID_UPLOAD_TOKEN",
        message: "Signed upload token is invalid or expired.",
      };
    }
    const validation = validatePngBuffer(pngBuffer);
    if (!validation.valid) {
      return {
        ok: false,
        statusCode: 400,
        code: "INVALID_PNG",
        message: validation.reason,
      };
    }
    active.stagedPng = pngBuffer;
    return { ok: true, width: validation.width, height: validation.height };
  }

  async completeStagedUpload(
    requestId: string,
    deviceId: string,
  ): Promise<UploadOutcome> {
    const active = this.pending.get(requestId);
    if (!active) {
      return {
        ok: false,
        statusCode: 404,
        code: "REQUEST_NOT_FOUND",
        message: "Screenshot request does not exist or has expired.",
      };
    }
    if (active.deviceId !== deviceId) {
      return {
        ok: false,
        statusCode: 403,
        code: "FORBIDDEN_DEVICE",
        message: "Authenticated device does not own this screenshot request.",
      };
    }
    if (!active.stagedPng) {
      return {
        ok: false,
        statusCode: 400,
        code: "UPLOAD_MISSING",
        message: "No PNG upload was received for this request.",
      };
    }
    return this.handleUpload(requestId, deviceId, active.stagedPng);
  }

  dispose(): void {
    for (const active of this.pending.values()) {
      clearTimeout(active.timer);
    }
    this.pending.clear();
  }
}
