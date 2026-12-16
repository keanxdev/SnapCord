import { loadServerlessConfig } from "../../server/config.js";
import { createDiscordRestClient } from "../../server/discordRest.js";
import { SupabaseServerlessStore } from "../../server/store.js";
import { handleV1Request } from "../../server/v1Router.js";

async function dispatch(request: Request): Promise<Response> {
  try {
    const config = loadServerlessConfig();
    const store = new SupabaseServerlessStore(config);
    const discordRest = createDiscordRestClient();
    return await handleV1Request(request, config, store, discordRest);
  } catch (err) {
    console.error("SnapCord /api/v1 dispatch error:", err);
    return new Response(
      JSON.stringify({
        error: { code: "INTERNAL_ERROR", message: "An internal server error occurred." },
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function POST(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function PUT(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return dispatch(request);
}
