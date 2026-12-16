# Supabase Migrations (`supabase/migrations`)

PostgreSQL schema migrations for SnapCord targeting Supabase project `kixofatnvkympeijukpf`.

## Rules

1. Inspect the remote Supabase project before creating or pushing the first migration (check existing tables, RLS policies, and whether the project is dedicated or shared).
2. Always write **additive, non-destructive** migrations.
3. Never run `supabase db reset` against the remote project.
4. Enable Row Level Security (RLS) on every user-owned table and verify cross-account isolation.
5. Never store screenshot image bytes in PostgreSQL.

Migrations will be authored starting in **M2** once remote project inspection is completed via the Supabase CLI.
