import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { ProfileSummary } from "@snapcord/contracts";
import { extractDiscordIdentity } from "./discordIdentity";

interface ProfileRow {
  id: string;
  discord_user_id: string;
  discord_username: string;
  discord_avatar: string | null;
  created_at: string;
  updated_at: string;
}

function mapRowToSummary(row: ProfileRow): ProfileSummary {
  return {
    id: row.id,
    discordUserId: row.discord_user_id,
    discordUsername: row.discord_username,
    discordAvatar: row.discord_avatar,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Loads the authenticated user's own SnapCord profile (enforced by RLS).
 * If the profile row does not yet exist, upserts it using the verified immutable Discord User ID.
 */
export async function fetchOrSyncProfile(
  client: SupabaseClient,
  user: User,
): Promise<{ profile: ProfileSummary | null; warning: string | null }> {
  const { data: existing, error: selectError } = await client
    .from("profiles")
    .select("id, discord_user_id, discord_username, discord_avatar, created_at, updated_at")
    .eq("id", user.id)
    .maybeSingle<ProfileRow>();

  if (selectError) {
    return {
      profile: null,
      warning: `Could not read profile from Supabase (${selectError.message}). Verify the M2 profiles migration and RLS policies are applied.`,
    };
  }

  if (existing) {
    return { profile: mapRowToSummary(existing), warning: null };
  }

  const identity = extractDiscordIdentity(user);
  if (!identity) {
    return {
      profile: null,
      warning: "Signed-in account does not include a verified Discord User ID.",
    };
  }

  const { data: created, error: upsertError } = await client
    .from("profiles")
    .upsert(
      {
        id: user.id,
        discord_user_id: identity.discordUserId,
        discord_username: identity.discordUsername,
        discord_avatar: identity.discordAvatar,
      },
      { onConflict: "id" },
    )
    .select("id, discord_user_id, discord_username, discord_avatar, created_at, updated_at")
    .single<ProfileRow>();

  if (upsertError || !created) {
    return {
      profile: null,
      warning: `Could not create SnapCord profile (${upsertError?.message ?? "unknown error"}).`,
    };
  }

  return { profile: mapRowToSummary(created), warning: null };
}
