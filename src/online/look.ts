/** Share the Locker look with friends (stored in your profile's badge). */
import { getOnline, updateProfile } from './api';
import { publicLook } from '../state/locker';
export async function publishLook() {
  const o = getOnline();
  if (o.status !== 'ready' || !o.me) return;
  try {
    await updateProfile({ badge: { ...o.me.badge, look: publicLook() } as typeof o.me.badge });
  } catch {
    /* offline: next time */
  }
}
