import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, webEnv } from "./env";

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(webEnv.supabaseUrl, webEnv.supabasePublishableKey, {
      auth: {
        flowType: "pkce",
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;
