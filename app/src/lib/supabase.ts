import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from './env';
import { createFetchWithTimeout } from './fetchWithTimeout';

/**
 * The single Supabase client for the app. Uses the public anon key only.
 * The service role key must never be used here: it lives only in Edge Function secrets.
 * Created lazily so the app can show the env error screen instead of crashing on import.
 */
let client: SupabaseClient | undefined;

export function getSupabase(): SupabaseClient {
  if (!client) {
    const env = getEnv();
    client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: createFetchWithTimeout(env.requestTimeoutMs) },
    });
  }
  return client;
}
