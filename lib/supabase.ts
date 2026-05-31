import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

let _client: SupabaseClient | null = null;

/**
 * Server-only Supabase client using the service role key.
 *
 * Never expose this client to the browser — the service role bypasses RLS.
 * It is used only for `wishlist` + enquiry-form persistence after the
 * Prisma teardown in Phase 9.
 */
export function getSupabase(): SupabaseClient {
  if (_client) return _client;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'Supabase not configured. Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.'
    );
  }
  _client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _client;
}
