/**
 * The one Supabase connection for the whole game (online hub + cloud save).
 * Configured by VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY at build time; without them the
 * game is fully offline and the Online tile says so. The SDK loads lazily so it never slows
 * down the offline game.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

// Try Line's own online server. Both values are public by design (every table is protected by
// Row Level Security), so they can live in the code; a .env file can point a build elsewhere.
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://asirjndgamtlqbsrzprm.supabase.co';
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || 'sb_publishable_nNklHh9j_vzIO4N7aCuzow_5dZkhFOJ';

export const onlineConfigured = !!(URL && KEY);

let client: Promise<SupabaseClient> | null = null;
export function sb(): Promise<SupabaseClient> {
  if (!onlineConfigured) return Promise.reject(new Error('Online is not set up for this build.'));
  if (!client)
    client = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(URL!, KEY!, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'tryline-auth' },
        realtime: { params: { eventsPerSecond: 40 } },
      }),
    );
  return client;
}

/** Supabase errors as plain text for the UI. */
export function errText(e: unknown): string {
  if (!e) return 'Something went wrong';
  if (typeof e === 'string') return e;
  const m = (e as { message?: string }).message ?? String(e);
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No connection';
  if (/duplicate key.*username/i.test(m)) return 'That username is taken';
  return m.replace(/^.*?ERROR:\s*/, '');
}
