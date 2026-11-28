/**
 * Cloud save: your whole profile in the `saves` table (Supabase), behind the same account as
 * the Online hub. Off when the build has no Supabase keys.
 */
import { getProfile, replaceProfile } from './store';
import type { Profile } from './types';
import { onlineConfigured, sb } from '../online/client';

export const syncAvailable = onlineConfigured;

export async function currentUser(): Promise<string | null> {
  if (!syncAvailable) return null;
  const { data } = await (await sb()).auth.getUser();
  return data.user?.email ?? (data.user ? 'this device' : null);
}

export async function sendMagicLink(email: string) {
  const { error } = await (await sb()).auth.signInWithOtp({ email, options: { emailRedirectTo: location.href } });
  if (error) throw error;
}

export async function signOut() {
  await (await sb()).auth.signOut();
}

export async function pushProfile() {
  const c = await sb();
  const { data } = await c.auth.getUser();
  if (!data.user) throw new Error('Sign in first.');
  const { error } = await c.from('saves').upsert({ user_id: data.user.id, data: getProfile(), updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function pullProfile(): Promise<boolean> {
  const c = await sb();
  const { data } = await c.auth.getUser();
  if (!data.user) throw new Error('Sign in first.');
  const { data: row, error } = await c.from('saves').select('data').eq('user_id', data.user.id).maybeSingle();
  if (error) throw error;
  if (!row) return false;
  replaceProfile(row.data as Profile);
  return true;
}
