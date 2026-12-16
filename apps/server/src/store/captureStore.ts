import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScreenshotRequestStatus } from "@snapcord/contracts";

export interface ScreenshotRequestRecord {
  id: string;
  userId: string;
  deviceId: string;
  discordUserId: string;
  guildId: string;
  channelId: string;
  status: ScreenshotRequestStatus;
  requestedAt: string;
  completedAt: string | null;
  expiresAt: string;
  failureReason: string | null;
}

export interface IScreenshotRequestRepository {
  createRequest(input: {
    userId: string;
    deviceId: string;
    discordUserId: string;
    guildId: string;
    channelId: string;
    expiresAt: string;
  }): Promise<ScreenshotRequestRecord>;
  markCapturing(requestId: string): Promise<void>;
  markCompleted(requestId: string, completedAt: string): Promise<void>;
  markFailed(requestId: string, reason: string): Promise<void>;
  markExpired(requestId: string): Promise<void>;
}

export class InMemoryScreenshotRequestRepository implements IScreenshotRequestRepository {
  readonly records = new Map<string, ScreenshotRequestRecord>();

  async createRequest(input: {
    userId: string;
    deviceId: string;
    discordUserId: string;
    guildId: string;
    channelId: string;
    expiresAt: string;
  }): Promise<ScreenshotRequestRecord> {
    const record: ScreenshotRequestRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      deviceId: input.deviceId,
      discordUserId: input.discordUserId,
      guildId: input.guildId,
      channelId: input.channelId,
      status: "pending",
      requestedAt: new Date().toISOString(),
      completedAt: null,
      expiresAt: input.expiresAt,
      failureReason: null,
    };
    this.records.set(record.id, record);
    return record;
  }

  async markCapturing(requestId: string): Promise<void> {
    const rec = this.records.get(requestId);
    if (rec && rec.status === "pending") {
      rec.status = "capturing";
    }
  }

  async markCompleted(requestId: string, completedAt: string): Promise<void> {
    const rec = this.records.get(requestId);
    if (rec) {
      rec.status = "completed";
      rec.completedAt = completedAt;
    }
  }

  async markFailed(requestId: string, reason: string): Promise<void> {
    const rec = this.records.get(requestId);
    if (rec) {
      rec.status = "failed";
      rec.failureReason = reason;
    }
  }

  async markExpired(requestId: string): Promise<void> {
    const rec = this.records.get(requestId);
    if (rec) {
      rec.status = "expired";
      rec.failureReason = "Screenshot request timed out before completion.";
    }
  }
}

export class SupabaseScreenshotRequestRepository implements IScreenshotRequestRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async createRequest(input: {
    userId: string;
    deviceId: string;
    discordUserId: string;
    guildId: string;
    channelId: string;
    expiresAt: string;
  }): Promise<ScreenshotRequestRecord> {
    const { data, error } = await this.supabase
      .from("screenshot_requests")
      .insert({
        user_id: input.userId,
        device_id: input.deviceId,
        discord_user_id: input.discordUserId,
        guild_id: input.guildId,
        channel_id: input.channelId,
        status: "pending",
        expires_at: input.expiresAt,
      })
      .select(
        "id, user_id, device_id, discord_user_id, guild_id, channel_id, status, requested_at, completed_at, expires_at, failure_reason",
      )
      .single();

    if (error || !data) {
      throw new Error(`Failed to create screenshot request: ${error?.message ?? "unknown"}`);
    }

    return {
      id: data.id,
      userId: data.user_id,
      deviceId: data.device_id,
      discordUserId: data.discord_user_id,
      guildId: data.guild_id,
      channelId: data.channel_id,
      status: data.status,
      requestedAt: data.requested_at,
      completedAt: data.completed_at,
      expiresAt: data.expires_at,
      failureReason: data.failure_reason,
    };
  }

  async markCapturing(requestId: string): Promise<void> {
    await this.supabase
      .from("screenshot_requests")
      .update({ status: "capturing" })
      .eq("id", requestId)
      .eq("status", "pending");
  }

  async markCompleted(requestId: string, completedAt: string): Promise<void> {
    await this.supabase
      .from("screenshot_requests")
      .update({ status: "completed", completed_at: completedAt })
      .eq("id", requestId);
  }

  async markFailed(requestId: string, reason: string): Promise<void> {
    await this.supabase
      .from("screenshot_requests")
      .update({ status: "failed", failure_reason: reason })
      .eq("id", requestId);
  }

  async markExpired(requestId: string): Promise<void> {
    await this.supabase
      .from("screenshot_requests")
      .update({
        status: "expired",
        failure_reason: "Screenshot request timed out before completion.",
      })
      .eq("id", requestId);
  }
}
