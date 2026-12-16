export type DeviceStatus = "online" | "offline" | "revoked";

export type ScreenshotRequestStatus =
  | "pending"
  | "capturing"
  | "completed"
  | "failed"
  | "expired";

export interface ProfileSummary {
  id: string;
  discordUserId: string;
  discordUsername: string;
  discordAvatar: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceSummary {
  id: string;
  deviceName: string;
  clientVersion: string | null;
  status: DeviceStatus;
  remoteScreenshotsEnabled: boolean;
  hasSavedRegion: boolean;
  lastHeartbeatAt: string | null;
  lastConnectedAt: string | null;
  createdAt: string;
}

export interface CreatePairingCodeResponse {
  /** Single-use short-lived pairing code displayed once in the web dashboard. */
  code: string;
  expiresAt: string; // ISO-8601 UTC timestamp
}

export interface RedeemPairingCodeRequest {
  code: string;
  deviceName: string;
  clientVersion: string;
}

export interface RedeemPairingCodeResponse {
  deviceId: string;
  /** Unique per-device bearer credential; stored locally via Windows DPAPI only. */
  deviceToken: string;
  deviceName: string;
}

export interface AuthorizedGuildSummary {
  id: string;
  guildId: string;
  guildName: string | null;
  authorized: boolean;
  channels: AuthorizedChannelSummary[];
}

export interface AuthorizedChannelSummary {
  id: string;
  channelId: string;
  authorized: boolean;
}

export interface ScreenshotRequestSummary {
  id: string;
  deviceId: string;
  guildId: string;
  channelId: string;
  status: ScreenshotRequestStatus;
  requestedAt: string;
  completedAt: string | null;
  expiresAt: string;
  failureReason: string | null;
}

export type DesktopCaptureFailureCode =
  | "PERMISSION_DISABLED"
  | "NO_REGION_SELECTED"
  | "MONITOR_UNAVAILABLE"
  | "CAPTURE_FAILED"
  | "UPLOAD_FAILED"
  | "REQUEST_EXPIRED"
  | "INVALID_REQUEST";

/** Desktop -> Vercel: periodic HTTPS heartbeat payload. */
export interface DeviceHeartbeatRequest {
  clientVersion: string;
  remoteScreenshotsEnabled: boolean;
  hasSavedRegion: boolean;
}

/** Vercel -> Desktop: heartbeat acknowledgment. */
export interface DeviceHeartbeatResponse {
  serverTime: string;
  nextPollMs: number;
}

/** Pending screenshot job returned to a polling desktop client. */
export interface PendingCaptureRequest {
  requestId: string;
  region: "saved";
  expiresAt: string;
}

/** Vercel -> Desktop: response from GET /api/v1/devices/poll. */
export interface DevicePollResponse {
  serverTime: string;
  nextPollMs: number;
  pendingRequest: PendingCaptureRequest | null;
}

/** Vercel -> Desktop: short-lived signed upload URL for private Supabase Storage. */
export interface CreateCaptureUploadUrlResponse {
  requestId: string;
  uploadUrl: string;
  storagePath: string;
  expiresAt: string;
  maxBytes: number;
}

/** Desktop -> Vercel: notify that PNG upload to private Storage completed. */
export interface CompleteCaptureRequest {
  width: number;
  height: number;
  mimeType: "image/png";
}

/** Desktop -> Vercel: notify that capture was refused or failed locally. */
export interface FailCaptureRequest {
  code: DesktopCaptureFailureCode;
  message: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}
