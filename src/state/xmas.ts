/** Christmas event: runs 1-31 December (dev: ?xmas forces it on). Unlocks are kept forever. */
import { useSyncExternalStore } from 'react';
import { update } from './store';
import { grant, ITEMS } from './locker';

export function isXmas(d = new Date()) {
  if (import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('xmas')) return true;
  return d.getMonth() === 11;
}
/** which advent doors can be opened today (1..25) */
export const adventDay = (d = new Date()) => (isXmas(d) ? Math.min(25, import.meta.env.DEV && new URLSearchParams(location.search).has('xmas') ? 25 : d.getDate()) : 0);

export interface AdventDoor {
  day: number;
  label: string;
  icon: string;
  coins?: number;
  pack?: string;
  item?: string;
}
const itemDoors = Object.fromEntries(ITEMS.filter((i) => i.src.startsWith('advent:')).map((i) => [Number(i.src.split(':')[1]), i.id]));
export const DOORS: AdventDoor[] = Array.from({ length: 25 }, (_, i) => {
  const day = i + 1;
  if (itemDoors[day]) return { day, label: ITEMS.find((x) => x.id === itemDoors[day])!.name, icon: '🎁', item: itemDoors[day] };
  if (day % 7 === 0) return { day, label: 'Christmas pack', icon: '🎄', pack: 'xmas' };
  if (day % 4 === 0) return { day, label: 'Gold pack', icon: '⭐', pack: 'gold' };
  return { day, label: `${(day * 150).toLocaleString()} coins`, icon: '🪙', coins: day * 150 };
});

const KEY = 'tl-advent';
let opened: number[] = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as number[];
  } catch {
    return [];
  }
})();
const subs = new Set<() => void>();
export const useAdvent = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => opened,
  );
export async function openDoor(day: number) {
  if (day > adventDay() || opened.includes(day)) return;
  const d = DOORS[day - 1];
  opened = [...opened, day];
  try {
    localStorage.setItem(KEY, JSON.stringify(opened));
  } catch {
    /* private mode */
  }
  subs.forEach((f) => f());
  if (d.coins) update((p) => (p.coins += d.coins!));
  if (d.item) grant(d.item);
  if (d.pack) {
    const m = await import('../ut/store');
    if (m.getUT().started) m.updateUT((s) => void s.packs.push(d.pack!));
    else update((p) => (p.coins += 3000));
  }
}
/** Christmas challenge results: a good score unlocks the festive rewards */
export function xmasChallengeDone(kind: 'snowball' | 'presents', score: number, total: number) {
  const good = score >= total * 0.5;
  if (good) grant(kind === 'snowball' ? 'tk-avalanche' : 'kit-jumper');
  return good;
}
