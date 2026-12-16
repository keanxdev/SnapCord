import type {
  AuthorizedGuildSummary,
  CreatePairingCodeResponse,
  DeviceSummary,
} from "@snapcord/contracts";
import { webEnv } from "./env";

function getApiBase(): string {
  return webEnv.apiBaseUrl ? webEnv.apiBaseUrl.replace(/\/+$/, "") : "";
}

async function apiRequest<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${getApiBase()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Backend request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) {
        message = body.error.message;
      }
    } catch {
      // Ignore non-JSON error responses
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export async function fetchUserDevices(accessToken: string): Promise<DeviceSummary[]> {
  const data = await apiRequest<{ devices: DeviceSummary[] }>("/api/v1/devices", accessToken);
  return data.devices;
}

export async function createPairingCode(
  accessToken: string,
): Promise<CreatePairingCodeResponse> {
  return apiRequest<CreatePairingCodeResponse>("/api/v1/pairing-codes", accessToken, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function revokeUserDevice(
  accessToken: string,
  deviceId: string,
): Promise<DeviceSummary> {
  const data = await apiRequest<{ device: DeviceSummary }>(
    `/api/v1/devices/${encodeURIComponent(deviceId)}/revoke`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return data.device;
}

export async function fetchAuthorizedGuilds(
  accessToken: string,
): Promise<AuthorizedGuildSummary[]> {
  const data = await apiRequest<{ guilds: AuthorizedGuildSummary[] }>(
    "/api/v1/discord/guilds",
    accessToken,
  );
  return data.guilds;
}

export async function authorizeDiscordChannel(
  accessToken: string,
  guildId: string,
  channelId: string,
  guildName?: string,
): Promise<AuthorizedGuildSummary> {
  const data = await apiRequest<{ guild: AuthorizedGuildSummary }>(
    `/api/v1/discord/guilds/${encodeURIComponent(guildId)}`,
    accessToken,
    {
      method: "PUT",
      body: JSON.stringify({
        channelId,
        ...(guildName ? { guildName } : {}),
      }),
    },
  );
  return data.guild;
}

export async function removeAuthorizedDiscordChannel(
  accessToken: string,
  guildId: string,
  channelId: string,
): Promise<void> {
  await apiRequest<{ removed: boolean }>(
    `/api/v1/discord/guilds/${encodeURIComponent(guildId)}/channels/${encodeURIComponent(channelId)}`,
    accessToken,
    { method: "DELETE" },
  );
}

export async function removeAuthorizedDiscordGuild(
  accessToken: string,
  guildId: string,
): Promise<void> {
  await apiRequest<{ removed: boolean }>(
    `/api/v1/discord/guilds/${encodeURIComponent(guildId)}`,
    accessToken,
    { method: "DELETE" },
  );
}
