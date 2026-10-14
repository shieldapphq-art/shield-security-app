import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { secureAuthStorage } from "./secureStorage";

const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? "").trim();
const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          storage: secureAuthStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
          storageKey: "supabase.auth.token",
        },
      })
    : null;
