import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AuthorizedChannelSummary,
  AuthorizedGuildSummary,
} from "@snapcord/contracts";

export interface IDiscordRepository {
  findUserIdByDiscordUserId(discordUserId: string): Promise<string | null>;
  listAuthorizedGuilds(userId: string): Promise<AuthorizedGuildSummary[]>;
  authorizeGuildChannel(
    userId: string,
    guildId: string,
    guildName: string | null,
    channelId: string,
  ): Promise<AuthorizedGuildSummary>;
  removeAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean>;
  isGuildAndChannelAuthorized(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean>;
}

export class InMemoryDiscordRepository implements IDiscordRepository {
  private readonly discordUserMap = new Map<string, string>();
  private readonly guilds = new Map<string, AuthorizedGuildSummary & { userId: string }>();

  registerDiscordUser(discordUserId: string, userId: string): void {
    this.discordUserMap.set(discordUserId, userId);
  }

  async findUserIdByDiscordUserId(discordUserId: string): Promise<string | null> {
    return this.discordUserMap.get(discordUserId) ?? null;
  }

  async listAuthorizedGuilds(userId: string): Promise<AuthorizedGuildSummary[]> {
    return Array.from(this.guilds.values())
      .filter((g) => g.userId === userId)
      .map(({ userId: _u, ...summary }) => ({
        ...summary,
        channels: [...summary.channels],
      }));
  }

  async authorizeGuildChannel(
    userId: string,
    guildId: string,
    guildName: string | null,
    channelId: string,
  ): Promise<AuthorizedGuildSummary> {
    const key = `${userId}:${guildId}`;
    let existing = this.guilds.get(key);
    if (!existing) {
      existing = {
        id: crypto.randomUUID(),
        userId,
        guildId,
        guildName,
        authorized: true,
        channels: [],
      };
      this.guilds.set(key, existing);
    } else {
      existing.authorized = true;
      if (guildName !== null) existing.guildName = guildName;
    }

    const existingChannel = existing.channels.find((c) => c.channelId === channelId);
    if (existingChannel) {
      existingChannel.authorized = true;
    } else {
      existing.channels.push({
        id: crypto.randomUUID(),
        channelId,
        authorized: true,
      });
    }

    const { userId: _u, ...summary } = existing;
    return { ...summary, channels: [...summary.channels] };
  }

  async removeAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const key = `${userId}:${guildId}`;
    const existing = this.guilds.get(key);
    if (!existing) return false;

    const before = existing.channels.length;
    existing.channels = existing.channels.filter((c) => c.channelId !== channelId);
    if (existing.channels.length === 0) {
      this.guilds.delete(key);
    }
    return existing.channels.length < before;
  }

  async isGuildAndChannelAuthorized(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const existing = this.guilds.get(`${userId}:${guildId}`);
    if (!existing || !existing.authorized) return false;
    return existing.channels.some((c) => c.channelId === channelId && c.authorized);
  }
}

interface DbGuildRow {
  id: string;
  user_id: string;
  guild_id: string;
  guild_name: string | null;
  authorized: boolean;
  discord_channels?: Array<{
    id: string;
    channel_id: string;
    authorized: boolean;
  }>;
}

export class SupabaseDiscordRepository implements IDiscordRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findUserIdByDiscordUserId(discordUserId: string): Promise<string | null> {
    const { data, error } = await this.supabase
      .from("profiles")
      .select("id")
      .eq("discord_user_id", discordUserId)
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new Error(`Failed to look up Discord user profile: ${error.message}`);
    }
    return data?.id ?? null;
  }

  async listAuthorizedGuilds(userId: string): Promise<AuthorizedGuildSummary[]> {
    const { data, error } = await this.supabase
      .from("discord_guilds")
      .select("id, user_id, guild_id, guild_name, authorized, discord_channels(id, channel_id, authorized)")
      .eq("user_id", userId)
      .returns<DbGuildRow[]>();

    if (error) {
      throw new Error(`Failed to list authorized guilds: ${error.message}`);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      guildId: row.guild_id,
      guildName: row.guild_name,
      authorized: row.authorized,
      channels: (row.discord_channels ?? []).map((c): AuthorizedChannelSummary => ({
        id: c.id,
        channelId: c.channel_id,
        authorized: c.authorized,
      })),
    }));
  }

  async authorizeGuildChannel(
    userId: string,
    guildId: string,
    guildName: string | null,
    channelId: string,
  ): Promise<AuthorizedGuildSummary> {
    const { data: guildRow, error: guildErr } = await this.supabase
      .from("discord_guilds")
      .upsert(
        {
          user_id: userId,
          guild_id: guildId,
          guild_name: guildName,
          authorized: true,
        },
        { onConflict: "user_id,guild_id" },
      )
      .select("id, user_id, guild_id, guild_name, authorized")
      .single<DbGuildRow>();

    if (guildErr || !guildRow) {
      throw new Error(`Failed to authorize guild: ${guildErr?.message ?? "unknown"}`);
    }

    const { error: channelErr } = await this.supabase
      .from("discord_channels")
      .upsert(
        {
          guild_id: guildRow.id,
          channel_id: channelId,
          authorized: true,
        },
        { onConflict: "guild_id,channel_id" },
      );

    if (channelErr) {
      throw new Error(`Failed to authorize channel: ${channelErr.message}`);
    }

    const list = await this.listAuthorizedGuilds(userId);
    const updated = list.find((g) => g.guildId === guildId);
    if (!updated) {
      throw new Error("Authorized guild not found after upsert.");
    }
    return updated;
  }

  async removeAuthorizedChannel(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const { data: guildRow, error: guildErr } = await this.supabase
      .from("discord_guilds")
      .select("id")
      .eq("user_id", userId)
      .eq("guild_id", guildId)
      .maybeSingle<{ id: string }>();

    if (guildErr || !guildRow) return false;

    const { error: deleteErr, count } = await this.supabase
      .from("discord_channels")
      .delete({ count: "exact" })
      .eq("guild_id", guildRow.id)
      .eq("channel_id", channelId);

    if (deleteErr) {
      throw new Error(`Failed to remove authorized channel: ${deleteErr.message}`);
    }

    return (count ?? 0) > 0;
  }

  async isGuildAndChannelAuthorized(
    userId: string,
    guildId: string,
    channelId: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from("discord_guilds")
      .select("id, authorized, discord_channels!inner(channel_id, authorized)")
      .eq("user_id", userId)
      .eq("guild_id", guildId)
      .eq("authorized", true)
      .eq("discord_channels.channel_id", channelId)
      .eq("discord_channels.authorized", true)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to verify guild/channel authorization: ${error.message}`);
    }
    return data !== null;
  }
}
