import type { User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { extractDiscordIdentity } from "../lib/discordIdentity";

function makeUser(overrides: Partial<User>): User {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("extractDiscordIdentity", () => {
  it("extracts immutable Discord snowflake ID from discord identity provider", () => {
    const user = makeUser({
      identities: [
        {
          id: "123456789012345678",
          user_id: "00000000-0000-0000-0000-000000000001",
          identity_id: "id-1",
          provider: "discord",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      user_metadata: {
        custom_claims: { global_name: "Kean" },
        avatar_url: "https://cdn.discordapp.com/avatars/123/abc.png",
      },
    });

    const result = extractDiscordIdentity(user);
    expect(result).toEqual({
      discordUserId: "123456789012345678",
      discordUsername: "Kean",
      discordAvatar: "https://cdn.discordapp.com/avatars/123/abc.png",
    });
  });

  it("rejects non-snowflake identifiers so usernames are never used as unique IDs", () => {
    const user = makeUser({
      user_metadata: {
        provider_id: "not_a_snowflake_username",
        full_name: "Kean",
      },
    });

    expect(extractDiscordIdentity(user)).toBeNull();
  });

  it("falls back to user_metadata.provider_id when identities array is omitted", () => {
    const user = makeUser({
      user_metadata: {
        provider_id: "987654321098765432",
        full_name: "SnapUser",
      },
    });

    const result = extractDiscordIdentity(user);
    expect(result?.discordUserId).toBe("987654321098765432");
    expect(result?.discordUsername).toBe("SnapUser");
    expect(result?.discordAvatar).toBeNull();
  });
});
