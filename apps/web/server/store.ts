import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AuthorizedGuildSummary,
  DeviceStatus,
  DeviceSummary,
  ScreenshotRequestStatus,
} from "@snapcord/contracts";
import type { ServerlessConfig } from "./config.js";

export interface ProfileRecord {
  id: string;
  discordUserId: string;
  discordUsername: string;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  deviceName: string;
  clientVersion: string | null;
  status: DeviceStatus;
  remoteScreenshotsEnabled: boolean;
  hasSavedRegion: boolean;
  lastHeartbeatAt: string | null;
  lastConnectedAt: string | null;
  createdAt: string;
}

export interface ScreenshotRequestRecord {
  id: string;
  userId: string;
  deviceId: string;
  discordUserId: string;
  guildId: string;
  channelId: string;
  status: ScreenshotRequestStatus;
  interactionToken: string | null;
  storageObjectPath: string | null;
  claimedAt: string | null;
  requestedAt: string;
  completedAt: string | null;
  expiresAt: string;
  failureReason: string | null;
}

export interface CreateScreenshotRequestInput {
  userId: string;
  deviceId: string;
  discordUserId: string;
  guildId: string;
  channelId: string;
  interactionToken: string;
  expiresAt: string;
}

export interface ServerlessStore {
  verifyUserAccessToken(accessToken: string): Promise<{ userId: string } | null>;
  getProfileByDiscordUserId(discordUserId: string): Promise<ProfileRecord | null>;
  createPairingCode(userId: string, codeHash: string, expiresAt: string): Promise<void>;
  redeemPairingCode(
    codeHash: string,
    deviceName: string,
    clientVersion: string,
    deviceTokenHash: string,
  ): Promise<{ deviceId: string; deviceName: string } | null>;
  listDevices(userId: string): Promise<DeviceSummary[]>;
  getActiveDeviceForUser(userId: string): Promise<DeviceRecord | null>;
  getDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null>;
  updateDeviceHeartbeat(
    deviceId: string,
    update: {
      clientVersion?: string | undefined;
      remoteScreenshotsEnabled?: boolean | undefined;
      hasSavedRegion?: boolean | undefined;
    },
  ): Promise<void>;
  revokeDevice(userId: string, deviceId: string): Promise<DeviceSummary | null>;
  rotateDeviceToken(
    userId: string,
    deviceId: string,
    newTokenHash: string,
  ): Promise<DeviceSummary | null>;
  listAuthorizedGuilds(userId: string): Promise<AuthorizedGuildSummary[]>;
  upsertAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
    guildName?: string,
  ): Promise<AuthorizedGuildSummary>;
  removeAuthorizedGuild(userId: string, guildId: string): Promise<boolean>;
  removeAuthorizedChannel(userId: string, guildId: string, channelId: string): Promise<boolean>;
  isGuildChannelAuthorized(userId: string, guildId: string, channelId: string): Promise<boolean>;
  countRecentRequests(userId: string, sinceIso: string): Promise<number>;
  createScreenshotRequest(input: CreateScreenshotRequestInput): Promise<ScreenshotRequestRecord>;
  claimNextPendingRequest(deviceId: string): Promise<ScreenshotRequestRecord | null>;
  getScreenshotRequestById(requestId: string): Promise<ScreenshotRequestRecord | null>;
  setScreenshotStoragePath(requestId: string, storagePath: string): Promise<void>;
  completeScreenshotRequest(requestId: string): Promise<void>;
  failScreenshotRequest(
    requestId: string,
    reason: string,
    status?: "failed" | "expired",
  ): Promise<void>;
  createSignedUploadUrl(storagePath: string): Promise<{ signedUrl: string }>;
  downloadTemporaryScreenshot(storagePath: string): Promise<Buffer>;
  deleteTemporaryScreenshot(storagePath: string): Promise<void>;
}

export function deriveDeviceStatus(
  rawStatus: string,
  lastHeartbeatAt: string | null,
  heartbeatTimeoutSeconds: number,
  nowMs = Date.now(),
): DeviceStatus {
  if (rawStatus === "revoked") return "revoked";
  if (!lastHeartbeatAt) return "offline";
  const hbMs = Date.parse(lastHeartbeatAt);
  if (!Number.isFinite(hbMs)) return "offline";
  return nowMs - hbMs <= heartbeatTimeoutSeconds * 1000 ? "online" : "offline";
}

interface DeviceRow {
  id: string;
  user_id: string;
  device_name: string;
  client_version: string | null;
  status: string;
  remote_screenshots_enabled: boolean;
  has_saved_region: boolean;
  last_heartbeat_at: string | null;
  last_connected_at: string | null;
  created_at: string;
}

interface RequestRow {
  id: string;
  user_id: string;
  device_id: string;
  discord_user_id: string;
  guild_id: string;
  channel_id: string;
  status: ScreenshotRequestStatus;
  interaction_token: string | null;
  storage_object_path: string | null;
  claimed_at: string | null;
  requested_at: string;
  completed_at: string | null;
  expires_at: string;
  failure_reason: string | null;
}

function mapDeviceRow(row: DeviceRow, heartbeatTimeoutSeconds: number): DeviceRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceName: row.device_name,
    clientVersion: row.client_version,
    status: deriveDeviceStatus(row.status, row.last_heartbeat_at, heartbeatTimeoutSeconds),
    remoteScreenshotsEnabled: Boolean(row.remote_screenshots_enabled),
    hasSavedRegion: Boolean(row.has_saved_region),
    lastHeartbeatAt: row.last_heartbeat_at,
    lastConnectedAt: row.last_connected_at,
    createdAt: row.created_at,
  };
}

function toDeviceSummary(record: DeviceRecord): DeviceSummary {
  return {
    id: record.id,
    deviceName: record.deviceName,
    clientVersion: record.clientVersion,
    status: record.status,
    remoteScreenshotsEnabled: record.remoteScreenshotsEnabled,
    hasSavedRegion: record.hasSavedRegion,
    lastHeartbeatAt: record.lastHeartbeatAt,
    lastConnectedAt: record.lastConnectedAt,
    createdAt: record.createdAt,
  };
}

function mapRequestRow(row: RequestRow): ScreenshotRequestRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceId: row.device_id,
    discordUserId: row.discord_user_id,
    guildId: row.guild_id,
    channelId: row.channel_id,
    status: row.status,
    interactionToken: row.interaction_token,
    storageObjectPath: row.storage_object_path,
    claimedAt: row.claimed_at,
    requestedAt: row.requested_at,
    completedAt: row.completed_at,
    expiresAt: row.expires_at,
    failureReason: row.failure_reason,
  };
}

export class SupabaseServerlessStore implements ServerlessStore {
  private readonly client: SupabaseClient;
  private readonly config: ServerlessConfig;

  constructor(config: ServerlessConfig) {
    this.config = config;
    if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured on the server.");
    }
    this.client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  async verifyUserAccessToken(accessToken: string): Promise<{ userId: string } | null> {
    const { data, error } = await this.client.auth.getUser(accessToken);
    if (error || !data.user) return null;
    return { userId: data.user.id };
  }

  async getProfileByDiscordUserId(discordUserId: string): Promise<ProfileRecord | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select("id, discord_user_id, discord_username")
      .eq("discord_user_id", discordUserId)
      .maybeSingle();

    if (error || !data) return null;
    return {
      id: data.id as string,
      discordUserId: data.discord_user_id as string,
      discordUsername: data.discord_username as string,
    };
  }

  async createPairingCode(userId: string, codeHash: string, expiresAt: string): Promise<void> {
    const { error } = await this.client.from("device_pairing_codes").insert({
      user_id: userId,
      code_hash: codeHash,
      expires_at: expiresAt,
    });
    if (error) throw new Error(`Failed to store pairing code: ${error.message}`);
  }

  async redeemPairingCode(
    codeHash: string,
    deviceName: string,
    clientVersion: string,
    deviceTokenHash: string,
  ): Promise<{ deviceId: string; deviceName: string } | null> {
    const nowIso = new Date().toISOString();
    const { data: codeRow, error: claimErr } = await this.client
      .from("device_pairing_codes")
      .update({ used_at: nowIso })
      .eq("code_hash", codeHash)
      .is("used_at", null)
      .gt("expires_at", nowIso)
      .select("id, user_id")
      .maybeSingle();

    if (claimErr || !codeRow) return null;

    // Auto-revoke any older active entry for the same PC name so re-pairing never creates duplicates
    await this.client
      .from("devices")
      .update({ status: "revoked" })
      .eq("user_id", codeRow.user_id)
      .eq("device_name", deviceName)
      .neq("status", "revoked");

    const { data: device, error: deviceErr } = await this.client
      .from("devices")
      .insert({
        user_id: codeRow.user_id,
        device_name: deviceName,
        device_token_hash: deviceTokenHash,
        client_version: clientVersion,
        status: "online",
        last_heartbeat_at: nowIso,
        last_connected_at: nowIso,
      })
      .select("id, device_name")
      .single();

    if (deviceErr || !device) {
      throw new Error(`Failed to create device record: ${deviceErr?.message ?? "unknown"}`);
    }

    return {
      deviceId: device.id as string,
      deviceName: device.device_name as string,
    };
  }

  async listDevices(userId: string): Promise<DeviceSummary[]> {
    const { data, error } = await this.client
      .from("devices")
      .select(
        "id, user_id, device_name, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) throw new Error(`Failed to list devices: ${error.message}`);
    return ((data ?? []) as DeviceRow[]).map((row) =>
      toDeviceSummary(mapDeviceRow(row, this.config.heartbeatTimeoutSeconds)),
    );
  }

  async getActiveDeviceForUser(userId: string): Promise<DeviceRecord | null> {
    const { data, error } = await this.client
      .from("devices")
      .select(
        "id, user_id, device_name, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .eq("user_id", userId)
      .neq("status", "revoked")
      .order("last_heartbeat_at", { ascending: false, nullsFirst: false })
      .limit(5);

    if (error || !data || data.length === 0) return null;
    const mapped = (data as DeviceRow[]).map((row) =>
      mapDeviceRow(row, this.config.heartbeatTimeoutSeconds),
    );
    return mapped.find((d) => d.status === "online") ?? mapped[0] ?? null;
  }

  async getDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null> {
    const { data, error } = await this.client
      .from("devices")
      .select(
        "id, user_id, device_name, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .eq("device_token_hash", tokenHash)
      .maybeSingle();

    if (error || !data) return null;
    return mapDeviceRow(data as DeviceRow, this.config.heartbeatTimeoutSeconds);
  }

  async updateDeviceHeartbeat(
    deviceId: string,
    update: {
      clientVersion?: string | undefined;
      remoteScreenshotsEnabled?: boolean | undefined;
      hasSavedRegion?: boolean | undefined;
    },
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: "online",
      last_heartbeat_at: nowIso,
      last_connected_at: nowIso,
    };
    if (update.clientVersion !== undefined) patch.client_version = update.clientVersion;
    if (update.remoteScreenshotsEnabled !== undefined) {
      patch.remote_screenshots_enabled = update.remoteScreenshotsEnabled;
    }
    if (update.hasSavedRegion !== undefined) {
      patch.has_saved_region = update.hasSavedRegion;
    }

    const { error } = await this.client
      .from("devices")
      .update(patch)
      .eq("id", deviceId)
      .neq("status", "revoked");

    if (error) throw new Error(`Failed to update device heartbeat: ${error.message}`);
  }

  async revokeDevice(userId: string, deviceId: string): Promise<DeviceSummary | null> {
    const { data, error } = await this.client
      .from("devices")
      .update({ status: "revoked" })
      .eq("id", deviceId)
      .eq("user_id", userId)
      .select(
        "id, user_id, device_name, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .maybeSingle();

    if (error || !data) return null;
    return toDeviceSummary(mapDeviceRow(data as DeviceRow, this.config.heartbeatTimeoutSeconds));
  }

  async rotateDeviceToken(
    userId: string,
    deviceId: string,
    newTokenHash: string,
  ): Promise<DeviceSummary | null> {
    const { data, error } = await this.client
      .from("devices")
      .update({ device_token_hash: newTokenHash, status: "offline" })
      .eq("id", deviceId)
      .eq("user_id", userId)
      .neq("status", "revoked")
      .select(
        "id, user_id, device_name, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .maybeSingle();

    if (error || !data) return null;
    return toDeviceSummary(mapDeviceRow(data as DeviceRow, this.config.heartbeatTimeoutSeconds));
  }

  async listAuthorizedGuilds(userId: string): Promise<AuthorizedGuildSummary[]> {
    const { data, error } = await this.client
      .from("discord_guilds")
      .select("id, guild_id, guild_name, authorized, discord_channels(id, channel_id, authorized)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) throw new Error(`Failed to list guilds: ${error.message}`);
    return (data ?? []).map((row) => ({
      id: row.id as string,
      guildId: row.guild_id as string,
      guildName: (row.guild_name as string | null) ?? null,
      authorized: Boolean(row.authorized),
      channels: (
        (row.discord_channels as Array<{ id: string; channel_id: string; authorized: boolean }>) ??
        []
      ).map((ch) => ({
        id: ch.id,
        channelId: ch.channel_id,
        authorized: Boolean(ch.authorized),
      })),
    }));
  }

  async upsertAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
    guildName?: string,
  ): Promise<AuthorizedGuildSummary> {
    const { data: guildRow, error: guildErr } = await this.client
      .from("discord_guilds")
      .upsert(
        {
          user_id: userId,
          guild_id: guildId,
          guild_name: guildName ?? null,
          authorized: true,
        },
        { onConflict: "user_id,guild_id" },
      )
      .select("id, guild_id, guild_name, authorized")
      .single();

    if (guildErr || !guildRow) {
      throw new Error(`Failed to authorize guild: ${guildErr?.message ?? "unknown"}`);
    }

    const { error: chErr } = await this.client.from("discord_channels").upsert(
      {
        guild_id: guildRow.id,
        channel_id: channelId,
        authorized: true,
      },
      { onConflict: "guild_id,channel_id" },
    );

    if (chErr) throw new Error(`Failed to authorize channel: ${chErr.message}`);

    const guilds = await this.listAuthorizedGuilds(userId);
    const matched = guilds.find((g) => g.guildId === guildId);
    if (!matched) throw new Error("Authorized guild not found after upsert.");
    return matched;
  }

  async removeAuthorizedGuild(userId: string, guildId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("discord_guilds")
      .delete()
      .eq("user_id", userId)
      .eq("guild_id", guildId)
      .select("id");
    if (error) throw new Error(`Failed to remove guild: ${error.message}`);
    return (data?.length ?? 0) > 0;
  }

  async removeAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const { data: guildRow } = await this.client
      .from("discord_guilds")
      .select("id")
      .eq("user_id", userId)
      .eq("guild_id", guildId)
      .maybeSingle();

    if (!guildRow) return false;

    const { data, error } = await this.client
      .from("discord_channels")
      .delete()
      .eq("guild_id", guildRow.id)
      .eq("channel_id", channelId)
      .select("id");

    if (error) throw new Error(`Failed to remove channel: ${error.message}`);
    return (data?.length ?? 0) > 0;
  }

  async isGuildChannelAuthorized(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const { data: guildRow } = await this.client
      .from("discord_guilds")
      .select("id, authorized")
      .eq("user_id", userId)
      .eq("guild_id", guildId)
      .eq("authorized", true)
      .maybeSingle();

    if (!guildRow) return false;

    const { data: chRow } = await this.client
      .from("discord_channels")
      .select("id")
      .eq("guild_id", guildRow.id)
      .eq("channel_id", channelId)
      .eq("authorized", true)
      .maybeSingle();

    return Boolean(chRow);
  }

  async countRecentRequests(userId: string, sinceIso: string): Promise<number> {
    const { count, error } = await this.client
      .from("screenshot_requests")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("requested_at", sinceIso);

    if (error) return 0;
    return count ?? 0;
  }

  async createScreenshotRequest(
    input: CreateScreenshotRequestInput,
  ): Promise<ScreenshotRequestRecord> {
    const { data, error } = await this.client
      .from("screenshot_requests")
      .insert({
        user_id: input.userId,
        device_id: input.deviceId,
        discord_user_id: input.discordUserId,
        guild_id: input.guildId,
        channel_id: input.channelId,
        status: "pending",
        interaction_token: input.interactionToken,
        expires_at: input.expiresAt,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create screenshot request: ${error?.message ?? "unknown"}`);
    }
    return mapRequestRow(data as RequestRow);
  }

  async claimNextPendingRequest(deviceId: string): Promise<ScreenshotRequestRecord | null> {
    const nowIso = new Date().toISOString();

    // Expire any overdue pending requests for this device first.
    await this.client
      .from("screenshot_requests")
      .update({
        status: "expired",
        failure_reason: "REQUEST_EXPIRED",
        interaction_token: null,
      })
      .eq("device_id", deviceId)
      .eq("status", "pending")
      .lte("expires_at", nowIso);

    const { data: nextRow, error: findErr } = await this.client
      .from("screenshot_requests")
      .select("id")
      .eq("device_id", deviceId)
      .eq("status", "pending")
      .gt("expires_at", nowIso)
      .order("requested_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (findErr || !nextRow) return null;

    // Atomic status transition pending -> capturing prevents duplicate delivery.
    const { data: claimed, error: claimErr } = await this.client
      .from("screenshot_requests")
      .update({
        status: "capturing",
        claimed_at: nowIso,
      })
      .eq("id", nextRow.id)
      .eq("device_id", deviceId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (claimErr || !claimed) return null;
    return mapRequestRow(claimed as RequestRow);
  }

  async getScreenshotRequestById(requestId: string): Promise<ScreenshotRequestRecord | null> {
    const { data, error } = await this.client
      .from("screenshot_requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();

    if (error || !data) return null;
    return mapRequestRow(data as RequestRow);
  }

  async setScreenshotStoragePath(requestId: string, storagePath: string): Promise<void> {
    const { error } = await this.client
      .from("screenshot_requests")
      .update({ storage_object_path: storagePath })
      .eq("id", requestId);
    if (error) throw new Error(`Failed to save storage path: ${error.message}`);
  }

  async completeScreenshotRequest(requestId: string): Promise<void> {
    const { error } = await this.client
      .from("screenshot_requests")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        interaction_token: null,
        storage_object_path: null,
      })
      .eq("id", requestId);
    if (error) throw new Error(`Failed to complete screenshot request: ${error.message}`);
  }

  async failScreenshotRequest(
    requestId: string,
    reason: string,
    status: "failed" | "expired" = "failed",
  ): Promise<void> {
    const { error } = await this.client
      .from("screenshot_requests")
      .update({
        status,
        failure_reason: reason,
        interaction_token: null,
        storage_object_path: null,
      })
      .eq("id", requestId);
    if (error) throw new Error(`Failed to mark screenshot request failed: ${error.message}`);
  }

  async createSignedUploadUrl(storagePath: string): Promise<{ signedUrl: string }> {
    const { data, error } = await this.client.storage
      .from(this.config.storageBucket)
      .createSignedUploadUrl(storagePath, { upsert: true });

    if (error || !data?.signedUrl) {
      throw new Error(`Failed to create signed upload URL: ${error?.message ?? "unknown"}`);
    }
    return { signedUrl: data.signedUrl };
  }

  async downloadTemporaryScreenshot(storagePath: string): Promise<Buffer> {
    const { data, error } = await this.client.storage
      .from(this.config.storageBucket)
      .download(storagePath);

    if (error || !data) {
      throw new Error(`Failed to download temporary screenshot: ${error?.message ?? "unknown"}`);
    }
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async deleteTemporaryScreenshot(storagePath: string): Promise<void> {
    await this.client.storage.from(this.config.storageBucket).remove([storagePath]);
  }
}
