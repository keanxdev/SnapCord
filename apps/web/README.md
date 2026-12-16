# SnapCord Web (`apps/web`)

Website, Discord OAuth2 sign-in, and user/device management dashboard.

- **Stack:** React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router 7, Supabase Auth (`@supabase/supabase-js`)
- **Deployment target:** Vercel
- **Implemented in:** **M2 — Website and Discord Account Authentication**

## Local Development

1. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_PUBLISHABLE_KEY` for Supabase project `kixofatnvkympeijukpf`.
2. Start the dev server:
   ```powershell
   corepack pnpm --filter @snapcord/web dev
   ```
3. Run checks:
   ```powershell
   corepack pnpm --filter @snapcord/web typecheck
   corepack pnpm --filter @snapcord/web test
   corepack pnpm --filter @snapcord/web build
   ```

## Security Boundary

`apps/web` uses only the public Supabase URL and publishable key protected by PostgreSQL Row Level Security (RLS). It MUST NEVER contain `SUPABASE_SERVICE_ROLE_KEY` or `DISCORD_BOT_TOKEN`.
