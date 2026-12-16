import { SlashCommandBuilder } from "discord.js";

export const SNAPCORD_SLASH_COMMANDS = [
  new SlashCommandBuilder()
    .setName("screenshot")
    .setDescription("Request an on-demand screenshot of your saved screen region from your paired Windows PC."),
  new SlashCommandBuilder()
    .setName("status")
    .setDescription("Check the connection status and remote screenshot permission of your paired Windows PC."),
];
