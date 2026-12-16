# SnapCord Server (`apps/server`) — Legacy Persistent Prototype

> **Architecture Notice (ADR-007 & ADR-008):** The persistent Fastify + `ws` + Discord.js Gateway architecture originally built in M3–M5 is superseded by stateless **Vercel Functions** (`/api/discord/interactions` + `/api/v1/*`), **Discord HTTP Interactions** (Ed25519 + REST follow-ups), **authenticated desktop HTTPS polling**, and **private Supabase Storage** (`temporary-screenshots`).
>
> Do **not** deploy `apps/server` to Railway or another paid persistent host. During M6 implementation, reusable domain logic (pairing, device auth, PNG validation, guild/channel auth, rate limiting) is being migrated into Vercel Functions and this persistent runtime will be retired.
