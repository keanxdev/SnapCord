# SnapCord Server (`apps/server`)

Persistent backend service hosting the REST API, authenticated desktop WebSocket hub (`/ws/device`), and centralized official Discord bot (M4–M5).

- **Stack:** Node.js, TypeScript, Fastify 5, `@fastify/cors`, `ws`, `zod`, `@supabase/supabase-js` (service role)
- **Deployment target:** Persistent container/VM host (never serverless functions)

## Local Development

1. Copy `.env.example` to `.env` and fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
2. Start the dev server:
   ```powershell
   corepack pnpm --filter @snapcord/server dev
   ```
3. Run checks:
   ```powershell
   corepack pnpm --filter @snapcord/server typecheck
   corepack pnpm --filter @snapcord/server test
   corepack pnpm --filter @snapcord/server build
   ```

## Security Boundary

`apps/server` is the sole holder of `SUPABASE_SERVICE_ROLE_KEY` and (in M4) `DISCORD_BOT_TOKEN`. It never logs tokens or pairing codes, stores only SHA-256 hashes of secrets, and disconnects WebSockets immediately on device revocation or token rotation.
