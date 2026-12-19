import { createBrowserClient } from "@supabase/ssr";
import { withTimeout } from "./timeout";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const CLIENT_OPTIONS = {
  global: { fetch: withTimeout((input, init) => fetch(input, init)) },
  // No postgrest retries: they break the 10 s rule, and the sync engine and the phone's copy retry instead.
  db: { retry: false },
};

let cached: ReturnType<typeof createBrowserClient> | null = null;

export function supabaseClient() {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase is not configured.");
  }
  if (!cached) cached = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY, CLIENT_OPTIONS);
  return cached;
}
