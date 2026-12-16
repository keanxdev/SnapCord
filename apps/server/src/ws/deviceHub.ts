import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import {
  WS_PROTOCOL_VERSION,
  type CaptureFailureCode,
  type DeviceHeartbeatAckMessage,
  type ServerToDesktopMessage,
} from "@snapcord/contracts";
import { hashSecret } from "../crypto/tokens.js";
import type { IDeviceRepository } from "../store/deviceStore.js";

const HeartbeatSchema = z.object({
  type: z.literal("device.heartbeat"),
  version: z.literal(WS_PROTOCOL_VERSION),
  clientVersion: z.string().min(1).max(64),
  remoteScreenshotsEnabled: z.boolean(),
  hasSavedRegion: z.boolean(),
  sentAt: z.string().min(1),
});

const CaptureStartedSchema = z.object({
  type: z.literal("capture.started"),
  version: z.literal(WS_PROTOCOL_VERSION),
  requestId: z.string().min(1),
});

const CaptureFailedSchema = z.object({
  type: z.literal("capture.failed"),
  version: z.literal(WS_PROTOCOL_VERSION),
  requestId: z.string().min(1),
  code: z.enum([
    "PERMISSION_DISABLED",
    "NO_REGION_SELECTED",
    "MONITOR_UNAVAILABLE",
    "CAPTURE_FAILED",
    "UPLOAD_FAILED",
    "REQUEST_EXPIRED",
    "INVALID_REQUEST",
  ]),
  message: z.string().max(300),
});

export interface CaptureEventSink {
  handleCaptureStarted(requestId: string, deviceId: string): Promise<void>;
  handleCaptureFailed(
    requestId: string,
    deviceId: string,
    code: CaptureFailureCode,
    message: string,
  ): Promise<void>;
}

interface ConnectedDeviceSocket {
  deviceId: string;
  userId: string;
  socket: WebSocket;
  lastHeartbeatMs: number;
}

export class DeviceHub {
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly connections = new Map<string, ConnectedDeviceSocket>();
  private readonly httpPollSeenMs = new Map<string, number>();
  private readonly pendingPollRequests = new Map<string, ServerToDesktopMessage>();
  private sweepTimer: NodeJS.Timeout | null = null;
  private captureSink: CaptureEventSink | null = null;

  constructor(
    private readonly repo: IDeviceRepository,
    private readonly heartbeatTimeoutMs: number,
  ) {}

  setCaptureEventSink(sink: CaptureEventSink): void {
    this.captureSink = sink;
  }

  recordHttpPoll(deviceId: string): void {
    this.httpPollSeenMs.set(deviceId, Date.now());
  }

  claimPendingPollRequest(deviceId: string): ServerToDesktopMessage | null {
    const msg = this.pendingPollRequests.get(deviceId) ?? null;
    if (msg) {
      this.pendingPollRequests.delete(deviceId);
    }
    return msg;
  }

  sendToDevice(deviceId: string, message: ServerToDesktopMessage): boolean {
    const conn = this.connections.get(deviceId);
    if (conn && conn.socket.readyState === WebSocket.OPEN) {
      conn.socket.send(JSON.stringify(message));
      return true;
    }

    if (this.isDeviceConnected(deviceId)) {
      this.pendingPollRequests.set(deviceId, message);
      return true;
    }

    return false;
  }

  start(): void {
    if (this.sweepTimer) return;
    const intervalMs = Math.max(5_000, Math.floor(this.heartbeatTimeoutMs / 2));
    this.sweepTimer = setInterval(() => {
      void this.sweepStaleConnections();
    }, intervalMs);
    this.sweepTimer.unref();
  }

  async stop(): Promise<void> {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }

    for (const conn of this.connections.values()) {
      conn.socket.close(1001, "Server shutting down");
    }
    this.connections.clear();

    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }

  isDeviceConnected(deviceId: string): boolean {
    const conn = this.connections.get(deviceId);
    if (conn !== undefined && conn.socket.readyState === WebSocket.OPEN) {
      return true;
    }
    const lastPoll = this.httpPollSeenMs.get(deviceId);
    return lastPoll !== undefined && Date.now() - lastPoll <= this.heartbeatTimeoutMs;
  }

  async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const urlPath = (req.url ?? "").split("?")[0];
    if (urlPath !== "/ws/device") {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length).trim()
        : "";

    if (!token) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const device = await this.repo.findDeviceByTokenHash(hashSecret(token));
    if (!device || device.status === "revoked") {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      void this.onSocketConnected(device.id, device.userId, ws);
    });
  }

  disconnectDevice(deviceId: string, code = 4001, reason = "Device credentials revoked"): void {
    this.httpPollSeenMs.delete(deviceId);
    this.pendingPollRequests.delete(deviceId);
    const existing = this.connections.get(deviceId);
    if (!existing) return;
    this.connections.delete(deviceId);
    existing.socket.close(code, reason);
  }

  private async onSocketConnected(deviceId: string, userId: string, ws: WebSocket): Promise<void> {
    // Replace any previous stale socket for the same device cleanly
    const prior = this.connections.get(deviceId);
    if (prior) {
      this.connections.delete(deviceId);
      prior.socket.close(4000, "Superseded by newer connection");
    }

    const nowMs = Date.now();
    const conn: ConnectedDeviceSocket = {
      deviceId,
      userId,
      socket: ws,
      lastHeartbeatMs: nowMs,
    };
    this.connections.set(deviceId, conn);
    await this.repo.markDeviceOnline(deviceId, new Date(nowMs).toISOString());

    ws.on("message", (raw) => {
      void this.onMessage(conn, raw.toString("utf8"));
    });

    ws.on("close", () => {
      const current = this.connections.get(deviceId);
      if (current?.socket === ws) {
        this.connections.delete(deviceId);
        void this.repo.markDeviceOffline(deviceId);
      }
    });

    ws.on("error", () => {
      // Close event handles cleanup
    });
  }

  private async onMessage(conn: ConnectedDeviceSocket, rawText: string): Promise<void> {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return;
    }

    const heartbeat = HeartbeatSchema.safeParse(parsedJson);
    if (heartbeat.success) {
      const nowIso = new Date().toISOString();
      conn.lastHeartbeatMs = Date.now();
      await this.repo.recordHeartbeat(conn.deviceId, {
        clientVersion: heartbeat.data.clientVersion,
        remoteScreenshotsEnabled: heartbeat.data.remoteScreenshotsEnabled,
        hasSavedRegion: heartbeat.data.hasSavedRegion,
        heartbeatAt: nowIso,
      });

      const ack: DeviceHeartbeatAckMessage = {
        type: "device.heartbeat.ack",
        version: WS_PROTOCOL_VERSION,
        serverTime: nowIso,
      };
      if (conn.socket.readyState === WebSocket.OPEN) {
        conn.socket.send(JSON.stringify(ack));
      }
      return;
    }

    const started = CaptureStartedSchema.safeParse(parsedJson);
    if (started.success && this.captureSink) {
      await this.captureSink.handleCaptureStarted(started.data.requestId, conn.deviceId);
      return;
    }

    const failed = CaptureFailedSchema.safeParse(parsedJson);
    if (failed.success && this.captureSink) {
      await this.captureSink.handleCaptureFailed(
        failed.data.requestId,
        conn.deviceId,
        failed.data.code,
        failed.data.message,
      );
    }
  }

  private async sweepStaleConnections(): Promise<void> {
    const cutoff = Date.now() - this.heartbeatTimeoutMs;
    for (const [deviceId, conn] of this.connections.entries()) {
      if (conn.lastHeartbeatMs < cutoff) {
        this.connections.delete(deviceId);
        conn.socket.close(4002, "Heartbeat timeout");
        await this.repo.markDeviceOffline(deviceId);
      }
    }
  }
}
