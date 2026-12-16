import {
  AttachmentBuilder,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  type ChatInputCommandInteraction,
} from "discord.js";
import { SNAPCORD_SLASH_COMMANDS } from "./commands.js";
import type { DiscordCommandHandler } from "./commandHandler.js";

export interface DiscordBotConfig {
  botToken: string;
  clientId: string;
}

export class DiscordBotService {
  private readonly client: Client;
  private started = false;

  constructor(
    private readonly config: DiscordBotConfig,
    private readonly handler: DiscordCommandHandler,
  ) {
    // Minimal gateway intent — only Guilds needed for slash command interactions
    this.client = new Client({
      intents: [GatewayIntentBits.Guilds],
    });
  }

  get isReady(): boolean {
    return this.client.isReady();
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    await this.registerSlashCommands();

    this.client.once(Events.ClientReady, (readyClient) => {
      console.log(`SnapCord Discord bot online as ${readyClient.user.tag}`);
    });

    this.client.on(Events.InteractionCreate, (interaction) => {
      if (!interaction.isChatInputCommand()) return;
      void this.onSlashCommand(interaction);
    });

    await this.client.login(this.config.botToken);
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    await this.client.destroy();
  }

  private async registerSlashCommands(): Promise<void> {
    const rest = new REST({ version: "10" }).setToken(this.config.botToken);
    const body = SNAPCORD_SLASH_COMMANDS.map((cmd) => cmd.toJSON());
    await rest.put(Routes.applicationCommands(this.config.clientId), { body });
  }

  private async onSlashCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const ctx = {
        discordUserId: interaction.user.id,
        guildId: interaction.guildId,
        channelId: interaction.channelId,
      };

      const result =
        interaction.commandName === "status"
          ? await this.handler.handleStatus(ctx)
          : interaction.commandName === "screenshot"
            ? await this.handler.handleScreenshot(ctx)
            : {
                ephemeral: true,
                content: "Unknown SnapCord command.",
              };

      if (result.attachment) {
        const file = new AttachmentBuilder(result.attachment.buffer, {
          name: result.attachment.filename,
        });
        await interaction.editReply({
          content: result.content,
          files: [file],
        });
      } else {
        await interaction.editReply({ content: result.content });
      }
    } catch {
      const fallback = "An unexpected error occurred while processing your SnapCord request.";
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: fallback }).catch(() => undefined);
      } else {
        await interaction
          .reply({ content: fallback, flags: MessageFlags.Ephemeral })
          .catch(() => undefined);
      }
    }
  }
}
