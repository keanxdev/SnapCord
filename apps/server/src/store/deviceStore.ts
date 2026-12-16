import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DeviceStatus, DeviceSummary } from "@snapcord/contracts";

export interface DeviceRecord {
  id: string;
  userId: string;
  deviceName: string;
  deviceTokenHash: string;
  clientVersion: string | null;
  status: DeviceStatus;
  remoteScreenshotsEnabled: boolean;
  hasSavedRegion: boolean;
  lastHeartbeatAt: string | null;
  lastConnectedAt: string | null;
  createdAt: string;
}

export interface PairingCodeRecord {
  id: string;
  userId: string;
  codeHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface HeartbeatUpdate {
  clientVersion: string;
  remoteScreenshotsEnabled: boolean;
  hasSavedRegion: boolean;
  heartbeatAt: string;
}

export interface IDeviceRepository {
  createPairingCode(userId: string, codeHash: string, expiresAt: string): Promise<PairingCodeRecord>;
  consumePairingCode(codeHash: string, nowIso: string): Promise<PairingCodeRecord | null>;
  createDevice(input: {
    userId: string;
    deviceName: string;
    deviceTokenHash: string;
    clientVersion: string;
  }): Promise<DeviceRecord>;
  findDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null>;
  listDevicesByUser(userId: string): Promise<DeviceRecord[]>;
  revokeDevice(userId: string, deviceId: string): Promise<DeviceRecord | null>;
  rotateDeviceToken(userId: string, deviceId: string, newTokenHash: string): Promise<DeviceRecord | null>;
  markDeviceOnline(deviceId: string, connectedAt: string): Promise<void>;
  markDeviceOffline(deviceId: string): Promise<void>;
  recordHeartbeat(deviceId: string, update: HeartbeatUpdate): Promise<void>;
}

export function toDeviceSummary(record: DeviceRecord): DeviceSummary {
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

/**
 * Deterministic in-memory repository used by automated integration tests.
 */
export class InMemoryDeviceRepository implements IDeviceRepository {
  private readonly devices = new Map<string, DeviceRecord>();
  private readonly pairingCodes = new Map<string, PairingCodeRecord>();

  async createPairingCode(userId: string, codeHash: string, expiresAt: string): Promise<PairingCodeRecord> {
    const record: PairingCodeRecord = {
      id: crypto.randomUUID(),
      userId,
      codeHash,
      expiresAt,
      usedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.pairingCodes.set(codeHash, record);
    return record;
  }

  async consumePairingCode(codeHash: string, nowIso: string): Promise<PairingCodeRecord | null> {
    const record = this.pairingCodes.get(codeHash);
    if (!record) return null;
    if (record.usedAt !== null) return null;
    if (Date.parse(record.expiresAt) <= Date.parse(nowIso)) return null;

    record.usedAt = nowIso;
    return record;
  }

  async createDevice(input: {
    userId: string;
    deviceName: string;
    deviceTokenHash: string;
    clientVersion: string;
  }): Promise<DeviceRecord> {
    const now = new Date().toISOString();
    const record: DeviceRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      deviceName: input.deviceName,
      deviceTokenHash: input.deviceTokenHash,
      clientVersion: input.clientVersion,
      status: "offline",
      remoteScreenshotsEnabled: false,
      hasSavedRegion: false,
      lastHeartbeatAt: null,
      lastConnectedAt: null,
      createdAt: now,
    };
    this.devices.set(record.id, record);
    return record;
  }

  async findDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null> {
    for (const device of this.devices.values()) {
      if (device.deviceTokenHash === tokenHash) {
        return device;
      }
    }
    return null;
  }

  async listDevicesByUser(userId: string): Promise<DeviceRecord[]> {
    return Array.from(this.devices.values())
      .filter((d) => d.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async revokeDevice(userId: string, deviceId: string): Promise<DeviceRecord | null> {
    const device = this.devices.get(deviceId);
    if (!device || device.userId !== userId) return null;
    device.status = "revoked";
    return device;
  }

  async rotateDeviceToken(
    userId: string,
    deviceId: string,
    newTokenHash: string,
  ): Promise<DeviceRecord | null> {
    const device = this.devices.get(deviceId);
    if (!device || device.userId !== userId || device.status === "revoked") return null;
    device.deviceTokenHash = newTokenHash;
    device.status = "offline";
    return device;
  }

  async markDeviceOnline(deviceId: string, connectedAt: string): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device || device.status === "revoked") return;
    device.status = "online";
    device.lastConnectedAt = connectedAt;
    device.lastHeartbeatAt = connectedAt;
  }

  async markDeviceOffline(deviceId: string): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device || device.status === "revoked") return;
    device.status = "offline";
  }

  async recordHeartbeat(deviceId: string, update: HeartbeatUpdate): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device || device.status === "revoked") return;
    device.status = "online";
    device.clientVersion = update.clientVersion;
    device.remoteScreenshotsEnabled = update.remoteScreenshotsEnabled;
    device.hasSavedRegion = update.hasSavedRegion;
    device.lastHeartbeatAt = update.heartbeatAt;
  }
}

interface DbDeviceRow {
  id: string;
  user_id: string;
  device_name: string;
  device_token_hash: string;
  client_version: string | null;
  status: DeviceStatus;
  remote_screenshots_enabled: boolean;
  has_saved_region: boolean;
  last_heartbeat_at: string | null;
  last_connected_at: string | null;
  created_at: string;
}

interface DbPairingRow {
  id: string;
  user_id: string;
  code_hash: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

function mapDeviceRow(row: DbDeviceRow): DeviceRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceName: row.device_name,
    deviceTokenHash: row.device_token_hash,
    clientVersion: row.client_version,
    status: row.status,
    remoteScreenshotsEnabled: row.remote_screenshots_enabled,
    hasSavedRegion: row.has_saved_region,
    lastHeartbeatAt: row.last_heartbeat_at,
    lastConnectedAt: row.last_connected_at,
    createdAt: row.created_at,
  };
}

function mapPairingRow(row: DbPairingRow): PairingCodeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    codeHash: row.code_hash,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
    createdAt: row.created_at,
  };
}

/**
 * Production Supabase PostgreSQL repository using server-side service role credentials.
 */
export class SupabaseDeviceRepository implements IDeviceRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async createPairingCode(userId: string, codeHash: string, expiresAt: string): Promise<PairingCodeRecord> {
    const { data, error } = await this.supabase
      .from("device_pairing_codes")
      .insert({ user_id: userId, code_hash: codeHash, expires_at: expiresAt })
      .select("id, user_id, code_hash, expires_at, used_at, created_at")
      .single<DbPairingRow>();

    if (error || !data) {
      throw new Error(`Failed to create pairing code: ${error?.message ?? "unknown"}`);
    }
    return mapPairingRow(data);
  }

  async consumePairingCode(codeHash: string, nowIso: string): Promise<PairingCodeRecord | null> {
    const { data, error } = await this.supabase
      .from("device_pairing_codes")
      .update({ used_at: nowIso })
      .eq("code_hash", codeHash)
      .is("used_at", null)
      .gt("expires_at", nowIso)
      .select("id, user_id, code_hash, expires_at, used_at, created_at")
      .maybeSingle<DbPairingRow>();

    if (error) {
      throw new Error(`Failed to consume pairing code: ${error.message}`);
    }
    return data ? mapPairingRow(data) : null;
  }

  async createDevice(input: {
    userId: string;
    deviceName: string;
    deviceTokenHash: string;
    clientVersion: string;
  }): Promise<DeviceRecord> {
    const { data, error } = await this.supabase
      .from("devices")
      .insert({
        user_id: input.userId,
        device_name: input.deviceName,
        device_token_hash: input.deviceTokenHash,
        client_version: input.clientVersion,
        status: "offline",
      })
      .select(
        "id, user_id, device_name, device_token_hash, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .single<DbDeviceRow>();

    if (error || !data) {
      throw new Error(`Failed to create device: ${error?.message ?? "unknown"}`);
    }
    return mapDeviceRow(data);
  }

  async findDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null> {
    const { data, error } = await this.supabase
      .from("devices")
      .select(
        "id, user_id, device_name, device_token_hash, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .eq("device_token_hash", tokenHash)
      .maybeSingle<DbDeviceRow>();

    if (error) {
      throw new Error(`Failed to look up device: ${error.message}`);
    }
    return data ? mapDeviceRow(data) : null;
  }

  async listDevicesByUser(userId: string): Promise<DeviceRecord[]> {
    const { data, error } = await this.supabase
      .from("devices")
      .select(
        "id, user_id, device_name, device_token_hash, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .returns<DbDeviceRow[]>();

    if (error) {
      throw new Error(`Failed to list devices: ${error.message}`);
    }
    return (data ?? []).map(mapDeviceRow);
  }

  async revokeDevice(userId: string, deviceId: string): Promise<DeviceRecord | null> {
    const { data, error } = await this.supabase
      .from("devices")
      .update({ status: "revoked" })
      .eq("id", deviceId)
      .eq("user_id", userId)
      .select(
        "id, user_id, device_name, device_token_hash, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .maybeSingle<DbDeviceRow>();

    if (error) {
      throw new Error(`Failed to revoke device: ${error.message}`);
    }
    return data ? mapDeviceRow(data) : null;
  }

  async rotateDeviceToken(
    userId: string,
    deviceId: string,
    newTokenHash: string,
  ): Promise<DeviceRecord | null> {
    const { data, error } = await this.supabase
      .from("devices")
      .update({ device_token_hash: newTokenHash, status: "offline" })
      .eq("id", deviceId)
      .eq("user_id", userId)
      .neq("status", "revoked")
      .select(
        "id, user_id, device_name, device_token_hash, client_version, status, remote_screenshots_enabled, has_saved_region, last_heartbeat_at, last_connected_at, created_at",
      )
      .maybeSingle<DbDeviceRow>();

    if (error) {
      throw new Error(`Failed to rotate device token: ${error.message}`);
    }
    return data ? mapDeviceRow(data) : null;
  }

  async markDeviceOnline(deviceId: string, connectedAt: string): Promise<void> {
    await this.supabase
      .from("devices")
      .update({ status: "online", last_connected_at: connectedAt, last_heartbeat_at: connectedAt })
      .eq("id", deviceId)
      .neq("status", "revoked");
  }

  async markDeviceOffline(deviceId: string): Promise<void> {
    await this.supabase
      .from("devices")
      .update({ status: "offline" })
      .eq("id", deviceId)
      .neq("status", "revoked");
  }

  async recordHeartbeat(deviceId: string, update: HeartbeatUpdate): Promise<void> {
    await this.supabase
      .from("devices")
      .update({
        status: "online",
        client_version: update.clientVersion,
        remote_screenshots_enabled: update.remoteScreenshotsEnabled,
        has_saved_region: update.hasSavedRegion,
        last_heartbeat_at: update.heartbeatAt,
      })
      .eq("id", deviceId)
      .neq("status", "revoked");
  }
}
