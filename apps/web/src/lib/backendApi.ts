import type { CreatePairingCodeResponse, DeviceSummary } from "@snapcord/contracts";
import { webEnv } from "./env";

function getApiBase(): string {
  return (webEnv.apiBaseUrl || "http://localhost:4000").replace(/\/+$/, "");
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
