import { loadServerlessConfig } from "../../server/config.js";
import { handleDiscordInteraction } from "../../server/interactionsHandler.js";
import { SupabaseServerlessStore } from "../../server/store.js";

export async function POST(request: Request): Promise<Response> {
  try {
    const config = loadServerlessConfig();
    const store = new SupabaseServerlessStore(config);
    return await handleDiscordInteraction(request, config, store);
  } catch (err) {
    console.error("Discord interaction handler error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
