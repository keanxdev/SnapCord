import type { ServerlessConfig } from "./config.js";
import { verifyDiscordSignature } from "./crypto.js";
import type { ServerlessStore } from "./store.js";

// Discord Interaction Types & Response Types
const INTERACTION_TYPE_PING = 1;
const INTERACTION_TYPE_APPLICATION_COMMAND = 2;

const RESPONSE_TYPE_PONG = 1;
const RESPONSE_TYPE_CHANNEL_MESSAGE_WITH_SOURCE = 4;
const RESPONSE_TYPE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE = 5;

const EPHEMERAL_FLAG = 1 << 6; // 64

interface DiscordInteractionPayload {
  type: number;
  id?: string;
  token?: string;
  guild_id?: string;
  channel_id?: string;
  data?: {
    name?: string;
  };
  member?: {
    user?: {
      id?: string;
    };
  };
  user?: {
    id?: string;
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function ephemeralMessage(content: string): Response {
  return jsonResponse({
    type: RESPONSE_TYPE_CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      content,
      flags: EPHEMERAL_FLAG,
    },
  });
}

export async function handleDiscordInteraction(
  request: Request,
  config: ServerlessConfig,
  store: ServerlessStore,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method Not Allowed" }, 405);
  }

  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");
  const rawBody = await request.text();

  if (!verifyDiscordSignature(rawBody, signature, timestamp, config.discordPublicKey)) {
    return jsonResponse({ error: "Invalid request signature" }, 401);
  }

  let interaction: DiscordInteractionPayload;
  try {
    interaction = JSON.parse(rawBody) as DiscordInteractionPayload;
  } catch {
    return jsonResponse({ error: "Malformed interaction payload" }, 400);
  }

  if (interaction.type === INTERACTION_TYPE_PING) {
    return jsonResponse({ type: RESPONSE_TYPE_PONG }, 200);
  }

  if (interaction.type !== INTERACTION_TYPE_APPLICATION_COMMAND) {
    return ephemeralMessage("Unsupported interaction type.");
  }

  const commandName = interaction.data?.name;
  const discordUserId = interaction.member?.user?.id ?? interaction.user?.id ?? "";
  const guildId = interaction.guild_id ?? "";
  const channelId = interaction.channel_id ?? "";
  const interactionToken = interaction.token ?? "";

  if (!discordUserId) {
    return ephemeralMessage("Could not verify your immutable Discord User ID.");
  }

  const profile = await store.getProfileByDiscordUserId(discordUserId);
  if (!profile) {
    return ephemeralMessage(
      "Your Discord account is not linked to SnapCord yet. Sign in on the SnapCord dashboard and pair your Windows PC first.",
    );
  }

  const device = await store.getActiveDeviceForUser(profile.id);

  if (commandName === "status") {
    if (!device) {
      return ephemeralMessage(
        "**SnapCord Status:** No paired Windows PC found. Generate a pairing code on the SnapCord dashboard to link your PC.",
      );
    }

    const lines = [
      `**Device:** ${device.deviceName}`,
      `**Connection:** ${device.status === "online" ? "Online (HTTPS polling active)" : "Offline"}`,
      `**Allow Remote Screenshots:** ${device.remoteScreenshotsEnabled ? "ON" : "OFF"}`,
      `**Saved Screen Region:** ${device.hasSavedRegion ? "Configured" : "Not configured"}`,
      device.lastHeartbeatAt ? `**Last Check-in:** ${device.lastHeartbeatAt}` : "**Last Check-in:** Never",
    ];
    return ephemeralMessage(lines.join("\n"));
  }

  if (commandName === "screenshot") {
    if (!guildId || !channelId) {
      return ephemeralMessage("`/screenshot` can only be used inside an authorized Discord server channel.");
    }

    const authorized = await store.isGuildChannelAuthorized(profile.id, guildId, channelId);
    if (!authorized) {
      return ephemeralMessage(
        "This Discord server/channel is not authorized in your SnapCord settings. Add it in your SnapCord dashboard first.",
      );
    }

    if (!device) {
      return ephemeralMessage(
        "No paired Windows PC is linked to your account. Pair your PC in the SnapCord desktop app first.",
      );
    }

    if (device.status !== "online") {
      return ephemeralMessage(
        `Your paired PC (**${device.deviceName}**) is currently offline. Open SnapCord on your Windows PC and try again.`,
      );
    }

    if (!device.remoteScreenshotsEnabled) {
      return ephemeralMessage(
        `Remote screenshots are turned **OFF** on **${device.deviceName}** (\`PERMISSION_DISABLED\`). Enable **Allow Remote Screenshots** in SnapCord on your PC to allow capture.`,
      );
    }

    if (!device.hasSavedRegion) {
      return ephemeralMessage(
        `No saved screenshot region is configured on **${device.deviceName}**. Select and save a screen region in SnapCord first.`,
      );
    }

    const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
    const recentCount = await store.countRecentRequests(profile.id, oneMinuteAgo);
    if (recentCount >= config.rateLimitMaxPerMinute) {
      return ephemeralMessage(
        "Rate limit reached. Please wait a moment before requesting another screenshot.",
      );
    }

    if (!interactionToken) {
      return ephemeralMessage("Missing Discord interaction token; cannot schedule follow-up.");
    }

    const expiresAt = new Date(Date.now() + config.captureRequestTtlSeconds * 1000).toISOString();
    await store.createScreenshotRequest({
      userId: profile.id,
      deviceId: device.id,
      discordUserId,
      guildId,
      channelId,
      interactionToken,
      expiresAt,
    });

    // Immediately acknowledge and defer the interaction (ephemeral); desktop polling + completion will deliver the PNG attachment via REST.
    return jsonResponse({
      type: RESPONSE_TYPE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: EPHEMERAL_FLAG,
      },
    });
  }

  return ephemeralMessage(`Unknown command: \`/${commandName ?? ""}\`.`);
}
