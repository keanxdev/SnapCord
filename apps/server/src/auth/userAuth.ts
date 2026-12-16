import type { SupabaseClient } from "@supabase/supabase-js";

export interface AuthenticatedUser {
  userId: string;
}

export interface IUserAuthVerifier {
  verifyAccessToken(accessToken: string): Promise<AuthenticatedUser | null>;
}

export class SupabaseUserAuthVerifier implements IUserAuthVerifier {
  constructor(private readonly supabase: SupabaseClient) {}

  async verifyAccessToken(accessToken: string): Promise<AuthenticatedUser | null> {
    if (!accessToken || accessToken.trim().length === 0) {
      return null;
    }

    const { data, error } = await this.supabase.auth.getUser(accessToken);
    if (error || !data.user) {
      return null;
    }

    return { userId: data.user.id };
  }
}
