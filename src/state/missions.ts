/** Update Day daily missions: progress from the new modes, and the daily spin. */
import type { ChallengeKind } from './types';
import { getProfile, update } from './store';

type FunKind = Extract<ChallengeKind, 'rumbleTry' | 'blitzWin' | 'megaHits'> | 'match' | 'win';
export function noteMission(kind: FunKind, n = 1) {
  if (kind === 'match' || kind === 'win') return; // counted by recordMatch
  update((p) => {
    for (const c of p.daily.challenges) if (!c.claimed && c.kind === kind) c.progress = Math.min(c.target, c.progress + n);
  });
}

const today = () => new Date().toISOString().slice(0, 10);
/** the spin wheel opens once a day, after your first match */
export const spinReady = () => {
  const d = getProfile().daily;
  return d.lastMatch === today() && d.spun !== today();
};
export const markSpun = () => update((p) => (p.daily.spun = today()));

export type SpinPrize = { label: string; icon: string; kind: 'coins' | 'pack' | 'cosmetic' | 'xp'; v: string | number };
export const SPIN_PRIZES: SpinPrize[] = [
  { label: '500 coins', icon: '🪙', kind: 'coins', v: 500 },
  { label: 'Bronze pack', icon: '📦', kind: 'pack', v: 'bronze' },
  { label: '1,500 coins', icon: '💰', kind: 'coins', v: 1500 },
  { label: 'XP boost', icon: '⚡', kind: 'xp', v: 800 },
  { label: 'Silver pack', icon: '🎁', kind: 'pack', v: 'silver' },
  { label: 'Cosmetic', icon: '👕', kind: 'cosmetic', v: 'spin' },
  { label: '3,000 coins', icon: '💎', kind: 'coins', v: 3000 },
  { label: 'Gold pack', icon: '🏆', kind: 'pack', v: 'gold' },
];
const XP_KEY = 'tl-xp-bonus';
export const xpBonus = () => {
  try {
    return Number(localStorage.getItem(XP_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
};
export async function givePrize(p: SpinPrize) {
  if (p.kind === 'coins') update((x) => (x.coins += Number(p.v)));
  if (p.kind === 'xp') localStorage.setItem(XP_KEY, String(xpBonus() + Number(p.v)));
  if (p.kind === 'pack') {
    const m = await import('../ut/store');
    if (m.getUT().started) m.updateUT((s) => void s.packs.push(String(p.v)));
    else update((x) => (x.coins += 2000));
  }
  if (p.kind === 'cosmetic') {
    const m = await import('./locker');
    const pool = m.ITEMS.filter((i) => i.src === 'spin' && !m.owns(i.id));
    if (pool.length) m.grant(pool[Math.floor(Math.random() * pool.length)].id);
    else update((x) => (x.coins += 1000));
  }
}
