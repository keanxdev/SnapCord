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

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}
