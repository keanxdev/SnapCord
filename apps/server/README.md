# SnapCord Server (`apps/server`)

Persistent backend service hosting the REST API, authenticated desktop WebSocket server, and centralized official Discord bot.

- **Stack:** Node.js, TypeScript, Fastify, `ws`, Discord.js, Supabase (server-side service role)
- **Deployment target:** Persistent container/VM host (not serverless functions)
- **Milestones:**
  - **M3:** Pairing codes, device registration/revocation, WSS hub, heartbeat
  - **M4:** Centralized Discord bot (`/screenshot`, `/status`), authorization, rate limiting
  - **M5:** End-to-end screenshot request routing, authenticated PNG upload, Discord attachment delivery

## Ownership Boundary

`apps/server` is the sole holder of the Discord bot token and the Supabase service-role key. It mediates all communication between Discord, the website, and paired desktop clients.
