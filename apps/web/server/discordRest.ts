const DISCORD_API_BASE = "https://discord.com/api/v10";

export interface DiscordRestClient {
  editOriginalMessage(applicationId: string, interactionToken: string, content: string): Promise<void>;
  sendScreenshotAttachment(
    applicationId: string,
    interactionToken: string,
    pngBytes: Buffer,
    content: string,
  ): Promise<void>;
}

export function createDiscordRestClient(
  fetchImpl: typeof fetch = fetch,
): DiscordRestClient {
  return {
    async editOriginalMessage(applicationId, interactionToken, content) {
      const url = `${DISCORD_API_BASE}/webhooks/${encodeURIComponent(applicationId)}/${encodeURIComponent(interactionToken)}/messages/@original`;
      const response = await fetchImpl(url, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ content }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`Discord REST follow-up failed (${response.status}): ${text}`);
      }
    },

    async sendScreenshotAttachment(applicationId, interactionToken, pngBytes, content) {
      const url = `${DISCORD_API_BASE}/webhooks/${encodeURIComponent(applicationId)}/${encodeURIComponent(interactionToken)}/messages/@original`;
      const form = new FormData();
      form.append(
        "payload_json",
        JSON.stringify({
          content,
          attachments: [
            {
              id: 0,
              filename: "snapcord-screenshot.png",
              description: "On-demand SnapCord screenshot",
            },
          ],
        }),
      );
      form.append(
        "files[0]",
        new Blob([new Uint8Array(pngBytes)], { type: "image/png" }),
        "snapcord-screenshot.png",
      );

      const response = await fetchImpl(url, {
        method: "PATCH",
        body: form,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`Discord REST attachment delivery failed (${response.status}): ${text}`);
      }
    },
  };
}
