#!/usr/bin/env node
/**
 * Registers SnapCord's /screenshot and /status slash commands via the Discord REST API.
 * No persistent Discord Gateway connection or discord.js Client is required.
 *
 * Usage:
 *   DISCORD_CLIENT_ID=... DISCORD_BOT_TOKEN=... node apps/web/scripts/register-discord-commands.mjs
 */

const clientId = (process.env.DISCORD_CLIENT_ID ?? "").trim();
const botToken = (process.env.DISCORD_BOT_TOKEN ?? "").trim();

if (!clientId || !botToken) {
  console.error("Error: DISCORD_CLIENT_ID and DISCORD_BOT_TOKEN environment variables are required.");
  process.exit(1);
}

const commands = [
  {
    name: "screenshot",
    description:
      "Request an on-demand screenshot of your saved screen region from your paired Windows PC.",
    type: 1,
    dm_permission: false,
  },
  {
    name: "status",
    description:
      "Check the connection status and remote screenshot permission of your paired Windows PC.",
    type: 1,
  },
];

const url = `https://discord.com/api/v10/applications/${encodeURIComponent(clientId)}/commands`;
const response = await fetch(url, {
  method: "PUT",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bot ${botToken}`,
  },
  body: JSON.stringify(commands),
});

if (!response.ok) {
  const errorText = await response.text().catch(() => "");
  console.error(`Discord command registration failed (${response.status}): ${errorText}`);
  process.exit(1);
}

const registered = await response.json();
console.log(
  `Successfully registered ${Array.isArray(registered) ? registered.length : commands.length} Discord slash commands (/screenshot, /status).`,
);
