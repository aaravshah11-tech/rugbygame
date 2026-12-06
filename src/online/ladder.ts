/**
 * Monthly friends ladder. Points from Rumble, Blitz and live matches; the month's table is
 * friends-only (stats.month_pts). When a new month starts, last month is settled on each phone:
 * 1st gets a unique trophy cosmetic and a "Champion of <Month>" badge, top 3 get rewards.
 */
import { getOnline, friendStats, nameOf } from './api';
import { sb } from './client';
import { update } from '../state/store';
import { grant } from '../state/locker';

const KEY = 'tl-ladder';
const CACHE = 'tl-ladder-cache';
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const monthName = (k: string) => new Date(Number(k.slice(0, 4)), Number(k.slice(5)) - 1, 1).toLocaleString('en-GB', { month: 'long' });
interface LadderState {
  month: string;
  pts: number;
  settled: string[];
  titles: string[];
}
function load(): LadderState {
  try {
    return { month: monthKey(), pts: 0, settled: [], titles: [], ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<LadderState>) };
  } catch {
    return { month: monthKey(), pts: 0, settled: [], titles: [] };
  }
}
let st = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(st));
  } catch {
    /* private mode */
  }
};
export const getLadder = () => {
  if (st.month !== monthKey()) st = { ...st, month: monthKey(), pts: 0 };
  return st;
};

async function push() {
  if (getOnline().status !== 'ready') return;
  const c = await sb();
  await c.rpc('submit_month', { p_month: st.month, p_pts: st.pts }).then(() => {}, () => {});
}
export function addLadderPoints(n: number, _why: string) {
  getLadder();
  st = { ...st, pts: st.pts + Math.max(0, Math.round(n)) };
  save();
  void push().catch(() => {});
}

export interface LadderRow {
  id: string;
  name: string;
  pts: number;
  me: boolean;
}
/** this month's table among friends (falls back to just you if the server isn't set up) */
export async function ladderTable(): Promise<LadderRow[]> {
  getLadder();
  const me = getOnline().me;
  let rows: LadderRow[] = [];
  try {
    const all = (await friendStats()) as unknown as { user_id: string; month?: string; month_pts?: number }[];
    rows = all.filter((r) => r.month === st.month || r.user_id === me?.id).map((r) => ({ id: r.user_id, name: nameOf(r.user_id), pts: r.user_id === me?.id ? st.pts : r.month_pts ?? 0, me: r.user_id === me?.id }));
  } catch {
    /* offline */
  }
  if (me && !rows.some((r) => r.me)) rows.push({ id: me.id, name: me.username, pts: st.pts, me: true });
  rows.sort((a, b) => b.pts - a.pts);
  try {
    localStorage.setItem(CACHE, JSON.stringify(rows.slice(0, 3)));
  } catch {
    /* private mode */
  }
  return rows;
}
export const cachedTop = (): LadderRow[] => {
  try {
    return JSON.parse(localStorage.getItem(CACHE) ?? '[]') as LadderRow[];
  } catch {
    return [];
  }
};

/** a new month: settle last month (once). Returns your finish, or null. */
export async function settleLastMonth(): Promise<{ month: string; rank: number; of: number } | null> {
  const prev = monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1));
  const s = load();
  if (s.settled.includes(prev) || getOnline().status !== 'ready') return null;
  const me = getOnline().me!;
  let rows: { id: string; pts: number }[] = [];
  try {
    const all = (await friendStats()) as unknown as { user_id: string; month?: string; month_pts?: number; last_month?: string; last_month_pts?: number }[];
    rows = all.map((r) => ({ id: r.user_id, pts: r.month === prev ? r.month_pts ?? 0 : r.last_month === prev ? r.last_month_pts ?? 0 : 0 }));
  } catch {
    return null;
  }
  const mine = s.month === prev ? s.pts : rows.find((r) => r.id === me.id)?.pts ?? 0;
  st = { ...getLadder(), settled: [...s.settled, prev] };
  save();
  if (mine <= 0) return null;
  rows = rows.filter((r) => r.id !== me.id);
  rows.push({ id: me.id, pts: mine });
  rows.sort((a, b) => b.pts - a.pts);
  const rank = rows.findIndex((r) => r.id === me.id) + 1;
  if (rank === 1) {
    grant('kit-gold');
    grant('bn-champ');
    grant('fr-champion');
    st = { ...st, titles: [...st.titles, `Champion of ${monthName(prev)}`] };
    save();
  }
  if (rank <= 3) update((p) => (p.coins += [0, 10000, 5000, 2500][rank]));
  return { month: prev, rank, of: rows.length };
}
