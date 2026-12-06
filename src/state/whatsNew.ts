/** Update Day: the "What's new" splash (once), the Welcome Back pack, and NEW badges until tried. */
import { update } from './store';

const SEEN = 'tl-update-day';
const TRIED = 'tl-tried';
export const NEW_KEYS = ['rumble', 'blitz', 'chaos', 'xmas', 'locker'] as const;
export type NewKey = (typeof NEW_KEYS)[number];

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};
export const splashDue = () => read(SEEN) !== '1';
export async function claimWelcome() {
  write(SEEN, '1');
  const m = await import('../ut/store');
  if (m.getUT().started) m.updateUT((s) => void s.packs.push('welcome'));
  else update((p) => (p.coins += 10000));
}
export const dismissSplash = () => write(SEEN, '1');
const tried = (): string[] => {
  try {
    return JSON.parse(read(TRIED) ?? '[]') as string[];
  } catch {
    return [];
  }
};
export const isNew = (k: NewKey) => !tried().includes(k);
export function markTried(k: NewKey) {
  const t = tried();
  if (!t.includes(k)) write(TRIED, JSON.stringify([...t, k]));
}
