/**
 * @deprecated Superseded by authenticated HTTPS polling & private Supabase Storage
 * contracts in `./api.ts` (see ADR-007 and ADR-008). Retained temporarily until the
 * M6 serverless migration removes `apps/server` WebSocket handlers.
 */
import type { AllowedScreenshotMimeType } from "./region.js";

export const WS_PROTOCOL_VERSION = 1 as const;

export type CaptureFailureCode =
  | "PERMISSION_DISABLED"
  | "NO_REGION_SELECTED"
  | "MONITOR_UNAVAILABLE"
  | "CAPTURE_FAILED"
  | "UPLOAD_FAILED"
  | "REQUEST_EXPIRED"
  | "INVALID_REQUEST";

/** Server -> Desktop: request a capture of the locally saved region. */
export interface CaptureRequestMessage {
  type: "capture.request";
  version: typeof WS_PROTOCOL_VERSION;
  requestId: string;
  region: "saved";
  expiresAt: string; // ISO-8601 UTC timestamp
}

/** Desktop -> Server: periodic heartbeat proving liveness and reporting permission state. */
export interface DeviceHeartbeatMessage {
  type: "device.heartbeat";
  version: typeof WS_PROTOCOL_VERSION;
  clientVersion: string;
  remoteScreenshotsEnabled: boolean;
  hasSavedRegion: boolean;
  sentAt: string; // ISO-8601 UTC timestamp
}

/** Server -> Desktop: acknowledgment of heartbeat. */
export interface DeviceHeartbeatAckMessage {
  type: "device.heartbeat.ack";
  version: typeof WS_PROTOCOL_VERSION;
  serverTime: string; // ISO-8601 UTC timestamp
}

/** Desktop -> Server: capture has started on the client. */
export interface CaptureStartedMessage {
  type: "capture.started";
  version: typeof WS_PROTOCOL_VERSION;
  requestId: string;
}

/** Desktop -> Server: capture succeeded and PNG was uploaded via HTTPS. */
export interface CaptureCompletedMessage {
  type: "capture.completed";
  version: typeof WS_PROTOCOL_VERSION;
  requestId: string;
  width: number;
  height: number;
  mimeType: AllowedScreenshotMimeType;
}

/** Desktop -> Server: capture could not be completed. */
export interface CaptureFailedMessage {
  type: "capture.failed";
  version: typeof WS_PROTOCOL_VERSION;
  requestId: string;
  code: CaptureFailureCode;
  message: string;
}

export type ServerToDesktopMessage =
  | CaptureRequestMessage
  | DeviceHeartbeatAckMessage;

export type DesktopToServerMessage =
  | DeviceHeartbeatMessage
  | CaptureStartedMessage
  | CaptureCompletedMessage
  | CaptureFailedMessage;

export type SnapCordWsMessage = ServerToDesktopMessage | DesktopToServerMessage;
