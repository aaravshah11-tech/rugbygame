/**
 * The Locker: cosmetics. Each item has a slot, a rarity and an unlock source. Owned items and
 * what's equipped live on this phone (localStorage); the look you wear online is shared with
 * friends through your profile badge.
 */
import { useSyncExternalStore } from 'react';
import type { Kit } from '../data/nations';
import { getProfile } from './store';
import { nationById } from '../data/nations';

export type Slot = 'kit' | 'boots' | 'headgear' | 'wristbands' | 'celebration' | 'tackle' | 'walkout' | 'frame' | 'banner';
export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
export const RARITY_COLOR: Record<Rarity, string> = { Common: '#9aa6ba', Uncommon: '#7de3a8', Rare: '#5cc8ff', Epic: '#c07bff', Legendary: '#eb8f48' };
export const SLOTS: { id: Slot; name: string }[] = [
  { id: 'kit', name: 'Kit design' },
  { id: 'boots', name: 'Boots' },
  { id: 'headgear', name: 'Headgear' },
  { id: 'wristbands', name: 'Wristbands' },
  { id: 'celebration', name: 'Try celebration' },
  { id: 'tackle', name: 'Tackle style' },
  { id: 'walkout', name: 'Walkout' },
  { id: 'frame', name: 'Card frame' },
  { id: 'banner', name: 'Profile banner' },
];

export interface Item {
  id: string;
  slot: Slot;
  name: string;
  rarity: Rarity;
  /** how you get it: 'start' | 'level:N' | 'ach:N' | 'pack' | 'pass:N' | 'advent:D' | 'xmas' | 'ladder' | 'streak' | 'spin' */
  src: string;
  /** colour / value the item applies */
  v?: string;
  kit?: Partial<Kit>;
}

const K = (primary: string, secondary: string, pattern: Kit['pattern'], shorts: string, socks: string): Partial<Kit> => ({ primary, secondary, accent: secondary, pattern, shorts, socks });
export const ITEMS: Item[] = [
  // kits (your team wears it in Quick Play, Rumble, Blitz and live matches)
  { id: 'kit-team', slot: 'kit', name: 'Team colours', rarity: 'Common', src: 'start' },
  { id: 'kit-retro', slot: 'kit', name: 'Retro Hoops', rarity: 'Uncommon', src: 'level:3', kit: K('#1e2640', '#dfd6ae', 'hoops', '#1e2640', '#1e2640') },
  { id: 'kit-sunset', slot: 'kit', name: 'Desert Sun', rarity: 'Rare', src: 'level:8', kit: K('#eb8f48', '#1e2640', 'sash', '#1e2640', '#eb8f48') },
  { id: 'kit-lilac', slot: 'kit', name: 'Forest Lilac', rarity: 'Rare', src: 'pass:10', kit: K('#3a2044', '#eb8f48', 'chevron', '#3a2044', '#3a2044') },
  { id: 'kit-teal', slot: 'kit', name: 'Deep Teal', rarity: 'Epic', src: 'ach:15', kit: K('#274245', '#dfd6ae', 'halves', '#274245', '#dfd6ae') },
  { id: 'kit-gold', slot: 'kit', name: 'Champion Gold', rarity: 'Legendary', src: 'ladder', kit: K('#d9b45c', '#111111', 'plain' as Kit['pattern'], '#111111', '#d9b45c') },
  { id: 'kit-santa', slot: 'kit', name: 'Santa', rarity: 'Epic', src: 'advent:24', kit: K('#c8102e', '#ffffff', 'hoops', '#ffffff', '#c8102e') },
  { id: 'kit-elf', slot: 'kit', name: 'Elf', rarity: 'Rare', src: 'advent:6', kit: K('#1f7a3a', '#c8102e', 'halves', '#c8102e', '#1f7a3a') },
  { id: 'kit-reindeer', slot: 'kit', name: 'Reindeer', rarity: 'Rare', src: 'advent:12', kit: K('#7a4a2a', '#e8d6b5', 'chevron', '#5a3420', '#e8d6b5') },
  { id: 'kit-jumper', slot: 'kit', name: 'Christmas Jumper', rarity: 'Legendary', src: 'xmas', kit: K('#b3122e', '#1f6b3a', 'stripes', '#1f6b3a', '#b3122e') },
  // boots
  { id: 'boots-black', slot: 'boots', name: 'Classic Black', rarity: 'Common', src: 'start', v: '#16181d' },
  { id: 'boots-white', slot: 'boots', name: 'Clean White', rarity: 'Common', src: 'level:2', v: '#eef1f5' },
  { id: 'boots-orange', slot: 'boots', name: 'Desert Orange', rarity: 'Uncommon', src: 'pack', v: '#eb8f48' },
  { id: 'boots-blue', slot: 'boots', name: 'Electric Blue', rarity: 'Rare', src: 'spin', v: '#2f7bff' },
  { id: 'boots-gold', slot: 'boots', name: 'Golden Boots', rarity: 'Legendary', src: 'ach:30', v: '#e2bd62' },
  { id: 'boots-candy', slot: 'boots', name: 'Candy Cane', rarity: 'Epic', src: 'advent:18', v: '#d6223a' },
  // headgear
  { id: 'head-none', slot: 'headgear', name: 'No caps', rarity: 'Common', src: 'start', v: 'none' },
  { id: 'head-classic', slot: 'headgear', name: 'Classic scrum caps', rarity: 'Common', src: 'start', v: '' },
  { id: 'head-black', slot: 'headgear', name: 'Black caps (whole team)', rarity: 'Uncommon', src: 'level:5', v: '#141414' },
  { id: 'head-gold', slot: 'headgear', name: 'Gold caps (whole team)', rarity: 'Epic', src: 'pass:20', v: '#e2bd62' },
  { id: 'head-santa', slot: 'headgear', name: 'Santa caps (whole team)', rarity: 'Rare', src: 'advent:9', v: '#c8102e' },
  // wristbands (shown on your Locker player card)
  { id: 'wrist-white', slot: 'wristbands', name: 'White tape', rarity: 'Common', src: 'start', v: '#ffffff' },
  { id: 'wrist-orange', slot: 'wristbands', name: 'Orange bands', rarity: 'Uncommon', src: 'pack', v: '#eb8f48' },
  { id: 'wrist-tricolour', slot: 'wristbands', name: 'Tricolour', rarity: 'Rare', src: 'streak', v: '#5cc8ff' },
  { id: 'wrist-holly', slot: 'wristbands', name: 'Holly', rarity: 'Rare', src: 'advent:3', v: '#1f7a3a' },
  // celebrations
  { id: 'cel-classic', slot: 'celebration', name: 'Classic', rarity: 'Common', src: 'start', v: 'classic' },
  { id: 'cel-slide', slot: 'celebration', name: 'Knee slide', rarity: 'Uncommon', src: 'level:4', v: 'slide' },
  { id: 'cel-dogpile', slot: 'celebration', name: 'Team dogpile', rarity: 'Rare', src: 'ach:8', v: 'dogpile' },
  { id: 'cel-backflip', slot: 'celebration', name: 'Backflip', rarity: 'Epic', src: 'level:12', v: 'backflip' },
  { id: 'cel-snowangel', slot: 'celebration', name: 'Snow angel', rarity: 'Rare', src: 'advent:15', v: 'snowangel' },
  { id: 'cel-unwrap', slot: 'celebration', name: 'Present unwrap', rarity: 'Epic', src: 'advent:21', v: 'unwrap' },
  // tackle style (the banner + sound on your big hits)
  { id: 'tk-standard', slot: 'tackle', name: 'Standard', rarity: 'Common', src: 'start', v: 'standard' },
  { id: 'tk-thunder', slot: 'tackle', name: 'Thunder', rarity: 'Rare', src: 'ach:5', v: 'thunder' },
  { id: 'tk-avalanche', slot: 'tackle', name: 'Avalanche', rarity: 'Epic', src: 'xmas', v: 'avalanche' },
  // walkout (your UT pack walkout background)
  { id: 'wo-standard', slot: 'walkout', name: 'Floodlights', rarity: 'Common', src: 'start', v: 'standard' },
  { id: 'wo-fireworks', slot: 'walkout', name: 'Fireworks', rarity: 'Epic', src: 'pass:30', v: 'fireworks' },
  { id: 'wo-snow', slot: 'walkout', name: 'Snowfall', rarity: 'Rare', src: 'advent:1', v: 'snow' },
  // card frame (your profile card, online)
  { id: 'fr-none', slot: 'frame', name: 'Plain', rarity: 'Common', src: 'start', v: '' },
  { id: 'fr-silver', slot: 'frame', name: 'Silver', rarity: 'Uncommon', src: 'level:6', v: 'silver' },
  { id: 'fr-gold', slot: 'frame', name: 'Gold', rarity: 'Rare', src: 'level:15', v: 'gold' },
  { id: 'fr-festive', slot: 'frame', name: 'Festive', rarity: 'Epic', src: 'advent:25', v: 'festive' },
  { id: 'fr-champion', slot: 'frame', name: 'Champion', rarity: 'Legendary', src: 'ladder', v: 'champion' },
  // banners (behind your name online)
  { id: 'bn-navy', slot: 'banner', name: 'Midnight', rarity: 'Common', src: 'start', v: 'linear-gradient(90deg,#1e2640,#131a2c)' },
  { id: 'bn-sun', slot: 'banner', name: 'Desert Sun', rarity: 'Uncommon', src: 'level:7', v: 'linear-gradient(90deg,#eb8f48,#1e2640)' },
  { id: 'bn-lilac', slot: 'banner', name: 'Forest Lilac', rarity: 'Rare', src: 'pack', v: 'linear-gradient(90deg,#3a2044,#eb8f48)' },
  { id: 'bn-teal', slot: 'banner', name: 'Yellow Sapling', rarity: 'Rare', src: 'spin', v: 'linear-gradient(90deg,#274245,#dfd6ae)' },
  { id: 'bn-xmas', slot: 'banner', name: 'Christmas Lights', rarity: 'Epic', src: 'advent:10', v: 'linear-gradient(90deg,#b3122e,#1f6b3a)' },
  { id: 'bn-champ', slot: 'banner', name: 'Champion of the Month', rarity: 'Legendary', src: 'ladder', v: 'linear-gradient(90deg,#d9b45c,#3a2044)' },
];
export const itemById = (id: string) => ITEMS.find((i) => i.id === id);
export const sourceText = (src: string) => {
  const [k, n] = src.split(':');
  return (
    { start: 'Starter item', level: `Reach level ${n}`, ach: `Unlock ${n} achievements`, pack: 'Chance in any pack', pass: `Online season pass level ${n}`, advent: `Advent calendar, ${n} December`, xmas: 'Christmas challenges', ladder: 'Win the monthly friends ladder', streak: 'Day 7 login streak', spin: 'Daily spin' } as Record<string, string>
  )[k] ?? src;
};

// ---------------------------------------------------------------- state
interface LockerState {
  owned: string[];
  equipped: Partial<Record<Slot, string>>;
  /** items not yet looked at (NEW badge) */
  fresh: string[];
}
const KEY = 'tl-locker';
const starters = ITEMS.filter((i) => i.src === 'start').map((i) => i.id);
function load(): LockerState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as LockerState | null;
    if (s) return { owned: [...new Set([...starters, ...s.owned])], equipped: s.equipped ?? {}, fresh: s.fresh ?? [] };
  } catch {
    /* fall through */
  }
  return { owned: starters, equipped: {}, fresh: [] };
}
let st = load();
const subs = new Set<() => void>();
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(st));
  } catch {
    /* private mode */
  }
  subs.forEach((f) => f());
  window.dispatchEvent(new CustomEvent('tl-locker'));
}
export const getLocker = () => st;
export function useLocker() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => st,
  );
}
export const owns = (id: string) => st.owned.includes(id);
/** unlock (returns true if it's new); announces it with a toast */
export function grant(id: string): boolean {
  const it = itemById(id);
  if (!it || owns(id)) return false;
  st = { ...st, owned: [...st.owned, id], fresh: [...st.fresh, id] };
  save();
  window.dispatchEvent(new CustomEvent('tl-unlock', { detail: { title: it.name, sub: `${it.rarity} ${SLOTS.find((s) => s.id === it.slot)?.name}`, color: RARITY_COLOR[it.rarity] } }));
  return true;
}
export function equip(id: string) {
  const it = itemById(id);
  if (!it || !owns(id)) return;
  st = { ...st, equipped: { ...st.equipped, [it.slot]: id }, fresh: st.fresh.filter((x) => x !== id) };
  save();
}
export const seen = (ids: string[]) => {
  if (!ids.some((i) => st.fresh.includes(i))) return;
  st = { ...st, fresh: st.fresh.filter((x) => !ids.includes(x)) };
  save();
};
export const equipped = (slot: Slot) => itemById(st.equipped[slot] ?? '') ?? ITEMS.find((i) => i.slot === slot && i.src === 'start')!;

/** a random pack cosmetic (8% of packs) */
export function packDrop(): string | null {
  if (Math.random() > 0.08) return null;
  const pool = ITEMS.filter((i) => i.src === 'pack' && !owns(i.id));
  if (!pool.length) return null;
  const it = pool[Math.floor(Math.random() * pool.length)];
  return grant(it.id) ? it.id : null;
}
/** level / achievement / pass unlocks: call when those change (cheap) */
export function checkUnlocks(level: number, achievements: number, passLevel: number) {
  for (const it of ITEMS) {
    const [k, n] = it.src.split(':');
    const N = Number(n);
    if ((k === 'level' && level >= N) || (k === 'ach' && achievements >= N) || (k === 'pass' && passLevel >= N)) grant(it.id);
  }
}

// ---------------------------------------------------------------- what the game reads
/** your kit for Quick Play / Rumble / Blitz / live matches (null = your team's own) */
export function equippedKit(base?: Kit): Kit | undefined {
  const k = equipped('kit');
  const boots = equipped('boots').v;
  const caps = equipped('headgear').v;
  const fav = base ?? nationById(getProfile().lastQuick?.home ?? 'ENG').kit;
  if (!k.kit && boots === '#16181d' && !caps) return undefined;
  return { ...fav, ...(k.kit ?? {}), boots, caps: caps || undefined } as Kit;
}
export const equippedCelebration = () => equipped('celebration').v ?? 'classic';
export const equippedTackle = () => equipped('tackle').v ?? 'standard';
/** what friends see online */
export const publicLook = () => ({ banner: equipped('banner').v, frame: equipped('frame').v, cel: equipped('celebration').name, kit: equipped('kit').id });
