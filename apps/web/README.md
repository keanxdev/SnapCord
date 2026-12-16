# SnapCord Web (`apps/web`)

Website, Discord OAuth2 sign-in, and user/device management dashboard.

- **Stack:** React, TypeScript, Vite, Tailwind CSS, Supabase Auth
- **Deployment target:** Vercel
- **Milestone:** Planned for **M2 — Website and Discord Account Authentication**

## Ownership Boundary

`apps/web` owns the marketing landing page, Discord OAuth sign-in flow, user dashboard, device pairing UI, Discord guild/channel authorization settings, and Windows installer download page.

It MUST NEVER contain Supabase service-role keys, Discord bot tokens, or direct desktop capture logic.
