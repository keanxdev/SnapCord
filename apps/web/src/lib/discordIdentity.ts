import type { User } from "@supabase/supabase-js";

export interface VerifiedDiscordIdentity {
  discordUserId: string;
  discordUsername: string;
  discordAvatar: string | null;
}

const DISCORD_SNOWFLAKE_RE = /^\d{15,22}$/;

/**
 * Extracts the immutable Discord User ID (snowflake) from a Supabase Auth user.
 * Never uses Discord usernames or display names as unique identifiers.
 */
export function extractDiscordIdentity(user: User): VerifiedDiscordIdentity | null {
  const discordProviderIdentity = user.identities?.find(
    (identity) => identity.provider === "discord",
  );

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const customClaims = (meta.custom_claims ?? {}) as Record<string, unknown>;

  const candidateId =
    (typeof discordProviderIdentity?.id === "string" && discordProviderIdentity.id.trim()) ||
    (typeof meta.provider_id === "string" && meta.provider_id.trim()) ||
    (typeof meta.sub === "string" && meta.sub.trim()) ||
    "";

  if (!DISCORD_SNOWFLAKE_RE.test(candidateId)) {
    return null;
  }

  const candidateUsername =
    (typeof customClaims.global_name === "string" && customClaims.global_name.trim()) ||
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    "Discord User";

  const candidateAvatar =
    typeof meta.avatar_url === "string" && meta.avatar_url.trim().length > 0
      ? meta.avatar_url.trim()
      : null;

  return {
    discordUserId: candidateId,
    discordUsername: candidateUsername,
    discordAvatar: candidateAvatar,
  };
}
