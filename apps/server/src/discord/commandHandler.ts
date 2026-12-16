import type { DeviceRecord, IDeviceRepository } from "../store/deviceStore.js";
import type { IDiscordRepository } from "../store/discordStore.js";
import type { SlidingWindowRateLimiter } from "./rateLimiter.js";

export interface DiscordCommandContext {
  discordUserId: string;
  guildId: string | null;
  channelId: string | null;
}

export interface AuthorizedScreenshotDispatch {
  userId: string;
  discordUserId: string;
  guildId: string;
  channelId: string;
  device: DeviceRecord;
}

export interface CommandResponse {
  ephemeral: boolean;
  content: string;
  attachment?: {
    filename: string;
    buffer: Buffer;
  };
  errorCode?:
    | "GUILD_ONLY"
    | "UNAUTHORIZED_USER"
    | "UNAUTHORIZED_CHANNEL"
    | "DEVICE_NOT_PAIRED"
    | "DEVICE_OFFLINE"
    | "PERMISSION_DISABLED"
    | "NO_REGION_SELECTED"
    | "RATE_LIMITED"
    | "CAPTURE_FAILED";
}

export interface DiscordCommandHandlerDeps {
  discordRepo: IDiscordRepository;
  deviceRepo: IDeviceRepository;
  isDeviceOnline: (deviceId: string) => boolean;
  rateLimiter: SlidingWindowRateLimiter;
  /**
   * M5 plugs in live end-to-end screenshot capture & upload delivery here.
   * In M4, omitting this hook returns a verified routing confirmation.
   */
  onAuthorizedScreenshot?: (
    dispatch: AuthorizedScreenshotDispatch,
  ) => Promise<CommandResponse>;
}

export class DiscordCommandHandler {
  constructor(private readonly deps: DiscordCommandHandlerDeps) {}

  async handleStatus(ctx: DiscordCommandContext): Promise<CommandResponse> {
    const userId = await this.deps.discordRepo.findUserIdByDiscordUserId(ctx.discordUserId);
    if (!userId) {
      return {
        ephemeral: true,
        errorCode: "UNAUTHORIZED_USER",
        content:
          "Your Discord account is not linked to SnapCord yet. Sign in on the SnapCord website to link your account.",
      };
    }

    const devices = (await this.deps.deviceRepo.listDevicesByUser(userId)).filter(
      (d) => d.status !== "revoked",
    );

    if (devices.length === 0) {
      return {
        ephemeral: true,
        errorCode: "DEVICE_NOT_PAIRED",
        content: [
          "**SnapCord Status**",
          "- Bot: Online",
          "- Linked PC: Not paired",
          "- Next step: Open the SnapCord dashboard, click **Pair a New PC**, and enter the code in the Windows app.",
        ].join("\n"),
      };
    }

    const primary =
      devices.find((d) => this.deps.isDeviceOnline(d.id)) ?? devices[0]!;
    const online = this.deps.isDeviceOnline(primary.id);
    const heartbeatDisplay = primary.lastHeartbeatAt
      ? `<t:${Math.floor(Date.parse(primary.lastHeartbeatAt) / 1000)}:R>`
      : "Never";

    return {
      ephemeral: true,
      content: [
        "**SnapCord Status**",
        "- Bot: Online",
        `- Device: **${primary.deviceName}**`,
        `- PC Status: ${online ? "Online" : "Offline"}`,
        `- Last Heartbeat: ${heartbeatDisplay}`,
        `- Remote Screenshots: ${primary.remoteScreenshotsEnabled ? "ON" : "OFF (Disabled on PC)"}`,
        `- Saved Screen Region: ${primary.hasSavedRegion ? "Configured" : "Not selected"}`,
      ].join("\n"),
    };
  }

  async handleScreenshot(ctx: DiscordCommandContext): Promise<CommandResponse> {
    if (!ctx.guildId || !ctx.channelId) {
      return {
        ephemeral: true,
        errorCode: "GUILD_ONLY",
        content:
          "Please run `/screenshot` inside an authorized Discord server channel.",
      };
    }

    // 1. Verify immutable Discord User ID -> SnapCord account
    const userId = await this.deps.discordRepo.findUserIdByDiscordUserId(ctx.discordUserId);
    if (!userId) {
      return {
        ephemeral: true,
        errorCode: "UNAUTHORIZED_USER",
        content:
          "Your Discord account is not linked to SnapCord. Sign in on the SnapCord website first.",
      };
    }

    // 2. Verify authorized guild and channel
    const authorized = await this.deps.discordRepo.isGuildAndChannelAuthorized(
      userId,
      ctx.guildId,
      ctx.channelId,
    );
    if (!authorized) {
      return {
        ephemeral: true,
        errorCode: "UNAUTHORIZED_CHANNEL",
        content: `This server or channel is not authorized for your SnapCord account. Authorize **Server ID:** \`${ctx.guildId}\` and **Channel ID:** \`${ctx.channelId}\` in your SnapCord dashboard.`,
      };
    }

    // 3. Find active paired device
    const activeDevices = (await this.deps.deviceRepo.listDevicesByUser(userId)).filter(
      (d) => d.status !== "revoked",
    );
    if (activeDevices.length === 0) {
      return {
        ephemeral: true,
        errorCode: "DEVICE_NOT_PAIRED",
        content:
          "No Windows PC is paired to your SnapCord account. Pair your PC from the SnapCord dashboard first.",
      };
    }

    // 4. Verify device is online via WSS
    const onlineDevice = activeDevices.find((d) => this.deps.isDeviceOnline(d.id));
    if (!onlineDevice) {
      return {
        ephemeral: true,
        errorCode: "DEVICE_OFFLINE",
        content:
          "Your paired Windows PC is currently offline. Open SnapCord on your PC and wait for it to reconnect.",
      };
    }

    // 5. Verify local remote screenshot consent
    if (!onlineDevice.remoteScreenshotsEnabled) {
      return {
        ephemeral: true,
        errorCode: "PERMISSION_DISABLED",
        content:
          "Remote screenshots are currently **OFF** on your Windows PC. Enable **Allow Remote Screenshots** in the SnapCord desktop app to allow captures.",
      };
    }

    // 6. Verify a screenshot region has been saved
    if (!onlineDevice.hasSavedRegion) {
      return {
        ephemeral: true,
        errorCode: "NO_REGION_SELECTED",
        content:
          "No screenshot area is saved on your Windows PC. Open SnapCord on Windows, select a screenshot area, and click **Save Selection**.",
      };
    }

    // 7. Enforce per-user and per-device rate limits
    const userLimit = this.deps.rateLimiter.check(`user:${userId}`);
    if (!userLimit.allowed) {
      return {
        ephemeral: true,
        errorCode: "RATE_LIMITED",
        content: `Rate limit reached. Please wait ${userLimit.retryAfterSeconds}s before requesting another screenshot.`,
      };
    }

    const deviceLimit = this.deps.rateLimiter.check(`device:${onlineDevice.id}`);
    if (!deviceLimit.allowed) {
      return {
        ephemeral: true,
        errorCode: "RATE_LIMITED",
        content: `This PC is receiving too many requests. Please wait ${deviceLimit.retryAfterSeconds}s and try again.`,
      };
    }

    // 8. Dispatch to M5 capture coordinator if wired; otherwise confirm verified M4 routing
    if (this.deps.onAuthorizedScreenshot) {
      return this.deps.onAuthorizedScreenshot({
        userId,
        discordUserId: ctx.discordUserId,
        guildId: ctx.guildId,
        channelId: ctx.channelId,
        device: onlineDevice,
      });
    }

    return {
      ephemeral: true,
      content: `Authorization and device routing verified for **${onlineDevice.deviceName}**. End-to-end PNG capture delivery activates in Milestone 5.`,
    };
  }
}
