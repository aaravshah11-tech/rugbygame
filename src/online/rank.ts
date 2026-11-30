/**
 * Try Line Online ranks and seasons.
 * Rank points (RP) come from live matches, challenges and the friends league. Seasons last
 * 4 weeks; when one ends your tier earns rewards (coins, a pack, a badge and an exclusive kit)
 * and RP resets. A free 30-level season pass fills with the RP you earn (losses don't take XP away).
 * Kept on the phone and shared with friends through stats.rp.
 */
import { useSyncExternalStore } from 'react';
import { update } from '../state/store';
import { updateUT } from '../ut/store';
import { audio } from '../util/audio';
import { submitRp } from './api';

export type Tier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Elite' | 'Legend';
export const TIERS: { id: Tier; at: number; c1: string; c2: string }[] = [
  { id: 'Bronze', at: 0, c1: '#c98d5e', c2: '#6e4026' },
  { id: 'Silver', at: 300, c1: '#e6ebf2', c2: '#7e8896' },
  { id: 'Gold', at: 700, c1: '#ecd08a', c2: '#a37a26' },
  { id: 'Platinum', at: 1200, c1: '#bfeee9', c2: '#3f8c88' },
  { id: 'Diamond', at: 1800, c1: '#b9cfff', c2: '#3d5bb8' },
  { id: 'Elite', at: 2500, c1: '#d4c2ff', c2: '#5b3fb0' },
  { id: 'Legend', at: 3300, c1: '#ffe2a6', c2: '#b0352f' },
];
export const tierOf = (rp: number) => [...TIERS].reverse().find((t) => rp >= t.at)!;
export const nextTier = (rp: number) => TIERS.find((t) => t.at > rp) ?? null;

// seasons: 4 weeks from Monday 2 Nov 2026
const ANCHOR = Date.UTC(2026, 10, 2);
const LEN = 28 * 864e5;
export const seasonNow = (t = Date.now()) => Math.max(1, Math.floor((t - ANCHOR) / LEN) + 1);
export const seasonEnds = (s = seasonNow()) => new Date(ANCHOR + s * LEN);

export const PASS_LEVELS = 30;
export const PASS_XP = 120;
export interface PassReward {
  coins?: number;
  pack?: string;
  label: string;
}
export const passReward = (lv: number): PassReward => {
  if (lv === 30) return { pack: 'premium', coins: 5000, label: 'Season kit + Premium Gold' };
  if (lv % 10 === 0) return { pack: 'gold', label: 'Gold Pack' };
  if (lv % 5 === 0) return { pack: 'silver', label: 'Silver Pack' };
  return { coins: 150 + lv * 15, label: `${150 + lv * 15} coins` };
};
export const seasonRewards = (t: Tier): { coins: number; pack: string; label: string } => {
  const i = TIERS.findIndex((x) => x.id === t);
  return { coins: [500, 1000, 2000, 3500, 5000, 7500, 10000][i], pack: ['bronze', 'silver', 'gold', 'gold', 'premium', 'premium', 'rare'][i], label: `${t} badge, ${t} kit and a player card` };
};

interface RankState {
  season: number;
  rp: number;
  xp: number;
  claimed: number[];
  /** finished seasons waiting to be claimed */
  pending: { season: number; tier: Tier; rp: number }[];
  /** cosmetics earned: badges and kits by tier + season */
  badges: string[];
  kits: string[];
  history: { at: number; d: number; why: string }[];
}
const KEY = 'tl-rank';
const fresh = (season: number): RankState => ({ season, rp: 0, xp: 0, claimed: [], pending: [], badges: [], kits: [], history: [] });
function load(): RankState {
  let s: RankState;
  try {
    s = { ...fresh(seasonNow()), ...(JSON.parse(localStorage.getItem(KEY) ?? 'null') as RankState) };
  } catch {
    s = fresh(seasonNow());
  }
  // a new season: bank the old tier's rewards, reset RP and the pass
  const now = seasonNow();
  if (s.season !== now) {
    if (s.rp > 0) s.pending = [...s.pending, { season: s.season, tier: tierOf(s.rp).id, rp: s.rp }];
    s = { ...s, season: now, rp: 0, xp: 0, claimed: [], history: [] };
  }
  return s;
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
}
export const getRank = () => st;
export function useRank() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => st,
  );
}
export const passLevel = (xp = st.xp) => Math.min(PASS_LEVELS, Math.floor(xp / PASS_XP));

/** add (or take away) rank points; returns before/after for the post-match bar */
export function addRp(d: number, why: string) {
  const before = st.rp;
  const rp = Math.max(0, Math.min(6000, before + Math.round(d)));
  st = { ...st, rp, xp: st.xp + Math.max(0, Math.round(d)) + 10, history: [{ at: Date.now(), d: rp - before, why }, ...st.history].slice(0, 30) };
  save();
  void submitRp(rp, st.season);
  return { before, after: rp, tierBefore: tierOf(before).id, tierAfter: tierOf(rp).id };
}
/** keep friends' view of your rank current (on opening the lobby) */
export const syncRank = () => void submitRp(st.rp, st.season);

export function claimPass(lv: number) {
  if (lv > passLevel() || st.claimed.includes(lv)) return;
  const r = passReward(lv);
  if (r.coins) update((p) => (p.coins += r.coins!));
  if (r.pack) updateUT((u) => void (u.started && u.packs.push(r.pack!)));
  st = { ...st, claimed: [...st.claimed, lv], kits: lv === 30 ? [...st.kits, `S${st.season}`] : st.kits };
  audio.coin();
  save();
}
export function claimSeason(season: number) {
  const p = st.pending.find((x) => x.season === season);
  if (!p) return;
  const r = seasonRewards(p.tier);
  update((q) => (q.coins += r.coins));
  updateUT((u) => void (u.started && u.packs.push(r.pack)));
  st = { ...st, pending: st.pending.filter((x) => x.season !== season), badges: [...st.badges, `${p.tier}:S${season}`], kits: [...st.kits, `${p.tier}:S${season}`] };
  audio.fanfare();
  save();
}

// head-to-head records in live matches, per friend
const H2H = 'tl-live-h2h';
export function h2h(id: string): { w: number; d: number; l: number } {
  try {
    return (JSON.parse(localStorage.getItem(H2H) ?? '{}') as Record<string, { w: number; d: number; l: number }>)[id] ?? { w: 0, d: 0, l: 0 };
  } catch {
    return { w: 0, d: 0, l: 0 };
  }
}
export function noteH2h(id: string, us: number, them: number) {
  try {
    const all = JSON.parse(localStorage.getItem(H2H) ?? '{}') as Record<string, { w: number; d: number; l: number }>;
    const r = all[id] ?? { w: 0, d: 0, l: 0 };
    if (us > them) r.w++;
    else if (us < them) r.l++;
    else r.d++;
    all[id] = r;
    localStorage.setItem(H2H, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}

/** Dev panel: set rank / pass XP, fake a finished season, reset everything online-rank related. */
export function devRank(patch: { rp?: number; xp?: number; pendingTier?: Tier; reset?: boolean }) {
  if (patch.reset) {
    st = fresh(seasonNow());
    try {
      localStorage.removeItem(H2H);
    } catch {
      /* private mode */
    }
  }
  if (patch.rp !== undefined) st = { ...st, rp: Math.max(0, Math.min(6000, patch.rp)) };
  if (patch.xp !== undefined) st = { ...st, xp: Math.max(0, patch.xp) };
  if (patch.pendingTier) st = { ...st, pending: [...st.pending, { season: st.season - 1 || 1, tier: patch.pendingTier, rp: TIERS.find((t) => t.id === patch.pendingTier)!.at }] };
  save();
  void submitRp(st.rp, st.season);
}
