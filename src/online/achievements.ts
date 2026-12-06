/**
 * Achievements: 42 of them in five categories, each with bronze / silver / gold tiers.
 * Worked out on the phone from your saved stats plus a few counters kept here; unlocks pop up
 * with a sound, and your best ones are shown on your online profile card.
 */
import { getProfile } from '../state/store';
import { getUT } from '../ut/store';
import { getOnline, updateProfile } from './api';
import { NATIONS } from '../data/nations';

export type Tier = 'bronze' | 'silver' | 'gold';
export type Category = 'Attack' | 'Defence' | 'Kicking' | 'Ultimate Team' | 'Social' | 'Legend';

export interface Counters {
  maxTriesMatch: number;
  maxTacklesMatch: number;
  maxScore: number;
  biggestWin: number;
  cleanSheets: number;
  comebacks: number;
  conversions: number;
  dropGoals: number;
  penaltiesKicked: number;
  longestGoal: number;
  packs: number;
  walkouts: number;
  trades: number;
  challengesSent: number;
  challengesWon: number;
  emotes: number;
  squadWins: number;
  liveMatches: number;
  clips: number;
  events: number;
  /** Update Day */
  megaHits: number;
  powerups: number;
  rumblePoints: number;
  rumbleWins: number;
  blitzWins: number;
  chaosWins: number;
  sevensWins: number;
  leagueTop3: number;
  leagueWins: number;
  curStreak: number;
  bestStreak: number;
}
const ZERO: Counters = {
  maxTriesMatch: 0, maxTacklesMatch: 0, maxScore: 0, biggestWin: 0, cleanSheets: 0, comebacks: 0, conversions: 0, dropGoals: 0, penaltiesKicked: 0, longestGoal: 0,
  packs: 0, walkouts: 0, trades: 0, challengesSent: 0, challengesWon: 0, emotes: 0, squadWins: 0, liveMatches: 0, clips: 0, events: 0, sevensWins: 0, leagueTop3: 0, leagueWins: 0, curStreak: 0, bestStreak: 0,
  megaHits: 0, powerups: 0, rumblePoints: 0, rumbleWins: 0, blitzWins: 0, chaosWins: 0,
};

export interface Facts extends Counters {
  matches: number;
  wins: number;
  tries: number;
  tackles: number;
  trophies: number;
  kickLevels: number;
  cards: number;
  utRating: number;
  sbcs: number;
  evoLevels: number;
  rivalsBest: number;
  championsWins: number;
  draftWins: number;
  momentStars: number;
  friends: number;
  tutorial: number;
  /** wins on Legend difficulty, by the nation you played as */
  legendWins: Record<string, number>;
}

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  cat: Category;
  /** value needed for bronze, silver, gold */
  tiers: [number, number, number];
  value: (f: Facts) => number;
  /** lower is better (Rivals division) */
  low?: boolean;
}

const A = (id: string, name: string, cat: Category, desc: string, tiers: [number, number, number], value: (f: Facts) => number, low = false): Achievement => ({ id, name, cat, desc, tiers, value, low });

export const ACHIEVEMENTS: Achievement[] = [
  // ---- Attack (10)
  A('first-try', 'Over the Line', 'Attack', 'Career tries', [1, 25, 100], (f) => f.tries),
  A('hat-trick', 'Hat-trick Hero', 'Attack', 'Tries in one match', [3, 4, 5], (f) => f.maxTriesMatch),
  A('winner', 'Winner', 'Attack', 'Matches won', [1, 25, 100], (f) => f.wins),
  A('streak', 'On a Roll', 'Attack', 'Best winning streak', [3, 5, 10], (f) => f.bestStreak),
  A('fifty', 'Half Century', 'Attack', 'Points in one match', [30, 40, 50], (f) => f.maxScore),
  A('thrashing', 'Thrashing', 'Attack', 'Biggest winning margin', [20, 35, 50], (f) => f.biggestWin),
  A('comeback', 'Never Say Die', 'Attack', 'Wins after trailing at half-time', [1, 3, 10], (f) => f.comebacks),
  A('veteran', 'Veteran', 'Attack', 'Matches played', [10, 50, 200], (f) => f.matches),
  A('silverware', 'Silverware', 'Attack', 'Trophies won', [1, 3, 10], (f) => f.trophies),
  A('sevens', 'Sevens Specialist', 'Attack', 'Sevens wins', [1, 5, 20], (f) => f.sevensWins),
  // ---- Defence (5)
  A('brick-wall', 'Brick Wall', 'Defence', 'Tackles in one match', [10, 15, 20], (f) => f.maxTacklesMatch),
  A('tackler', 'Tackle Machine', 'Defence', 'Career tackles', [50, 250, 1000], (f) => f.tackles),
  A('clean-sheet', 'Shut Out', 'Defence', 'Matches without conceding', [1, 5, 15], (f) => f.cleanSheets),
  A('defender', 'Last Line', 'Defence', 'Wins where you conceded 7 or less', [1, 5, 15], (f) => f.cleanSheets),
  A('workhorse', 'Workhorse', 'Defence', 'Tackles in one match (forwards earn it too)', [5, 8, 12], (f) => f.maxTacklesMatch),
  // ---- Kicking (7)
  A('fifty-pen', '50m Penalty', 'Kicking', 'Longest goal kick (metres)', [35, 42, 50], (f) => f.longestGoal),
  A('converter', 'Reliable Boot', 'Kicking', 'Conversions kicked', [5, 50, 200], (f) => f.conversions),
  A('drop-goal', 'Drop Goal Specialist', 'Kicking', 'Drop goals', [1, 5, 20], (f) => f.dropGoals),
  A('pens', 'Three Points', 'Kicking', 'Penalty goals', [1, 10, 50], (f) => f.penaltiesKicked),
  A('kick-levels', 'Kicking Challenge', 'Kicking', 'Kicking Challenge levels passed', [1, 3, 5], (f) => f.kickLevels),
  A('tutorial', 'Graduate', 'Kicking', 'Finished the tutorial', [1, 1, 1], (f) => f.tutorial),
  A('kick-event', 'Daily Kicker', 'Kicking', 'Daily events played', [1, 7, 30], (f) => f.events),
  // ---- Ultimate Team (11)
  A('pack-addict', 'Pack Addict', 'Ultimate Team', 'Packs opened', [10, 50, 200], (f) => f.packs),
  A('walkout', 'Walkout!', 'Ultimate Team', 'Walkouts packed', [1, 5, 20], (f) => f.walkouts),
  A('collector', 'Collector', 'Ultimate Team', 'Cards in your club', [50, 150, 400], (f) => f.cards),
  A('ut-rating', 'Dream Team', 'Ultimate Team', 'Squad rating', [75, 82, 88], (f) => f.utRating),
  A('sbc', 'Squad Builder', 'Ultimate Team', 'SBCs completed', [1, 10, 30], (f) => f.sbcs),
  A('evo', 'Evolution', 'Ultimate Team', 'Evolution levels', [1, 5, 15], (f) => f.evoLevels),
  A('rivals', 'Climber', 'Ultimate Team', 'Best Division Rivals division', [7, 4, 1], (f) => f.rivalsBest, true),
  A('champions', 'Weekend Warrior', 'Ultimate Team', 'Champions wins', [1, 10, 40], (f) => f.championsWins),
  A('draft', 'Drafted', 'Ultimate Team', 'Draft wins', [1, 4, 12], (f) => f.draftWins),
  A('moments', 'Moment Maker', 'Ultimate Team', 'Moments stars', [3, 10, 21], (f) => f.momentStars),
  A('trader', 'Trader', 'Ultimate Team', 'Trades completed', [1, 5, 20], (f) => f.trades),
  // ---- Social (9)
  A('friends', 'Squad Goals', 'Social', 'Friends', [1, 5, 10], (f) => f.friends),
  A('challenger', 'Challenger', 'Social', 'Challenges sent', [1, 10, 50], (f) => f.challengesSent),
  A('beat-you', 'Beat My Score', 'Social', 'Challenges won', [1, 10, 30], (f) => f.challengesWon),
  A('emotes', 'Hype Man', 'Social', 'Emotes sent', [5, 25, 100], (f) => f.emotes),
  A('squad-slayer', 'Squad Slayer', 'Social', 'Wins against friends’ squads', [1, 5, 20], (f) => f.squadWins),
  A('league-podium', 'Podium', 'Social', 'Friends League top-3 finishes', [1, 3, 10], (f) => f.leagueTop3),
  A('league-champ', 'League Champion', 'Social', 'Friends League wins', [1, 3, 10], (f) => f.leagueWins),
  A('live', 'Head to Head', 'Social', 'Live matches played', [1, 10, 50], (f) => f.liveMatches),
  A('director', 'Director', 'Social', 'Try clips saved', [1, 5, 20], (f) => f.clips),
  // Update Day
  A('mega', 'Wrecking Ball', 'Defence', 'MEGA HITs in Rugby Rumble', [1, 10, 50], (f) => f.megaHits),
  A('powerups', 'Power Hungry', 'Attack', 'Rumble power-ups collected', [3, 25, 100], (f) => f.powerups),
  A('rumble-pts', 'Showtime', 'Attack', 'Points scored in Rugby Rumble', [25, 250, 1000], (f) => f.rumblePoints),
  A('rumble-wins', 'Rumble King', 'Attack', 'Rugby Rumble wins', [1, 10, 40], (f) => f.rumbleWins),
  A('blitz-wins', 'Break-time Hero', 'Attack', 'Blitz wins', [1, 10, 40], (f) => f.blitzWins),
  A('chaos-wins', 'Agent of Chaos', 'Attack', 'Wins with a Chaos modifier', [1, 5, 20], (f) => f.chaosWins),
  // ---- Legend: beat Legend difficulty with each nation (bronze 1 win, silver 3, gold 10)
  A('legend-any', 'Legendary', 'Legend', 'Nations you have beaten Legend with', [1, 5, 15], (f) => Object.values(f.legendWins).filter((n) => n > 0).length),
  ...NATIONS.map((n) => A(`legend-${n.id}`, `Legend of ${n.name}`, 'Legend', `Wins on Legend as ${n.name}`, [1, 3, 10], (f) => f.legendWins[n.id] ?? 0)),
];

// ---------------------------------------------------------------- storage
const KEY = 'tl-achievements';
interface Saved {
  counters: Counters;
  unlocked: Record<string, Tier>;
  legend?: Record<string, number>;
}
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as Saved;
    return { counters: { ...ZERO, ...s.counters }, unlocked: s.unlocked ?? {}, legend: s.legend ?? {} };
  } catch {
    return { counters: { ...ZERO }, unlocked: {}, legend: {} };
  }
}
let saved = load();
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* private mode */
  }
}
export const getAchievements = () => saved;

/** add to a counter (or raise a best) and check for unlocks */
export function bump(k: keyof Counters, n = 1, mode: 'add' | 'max' = 'add') {
  saved.counters[k] = mode === 'max' ? Math.max(saved.counters[k], n) : saved.counters[k] + n;
  persist();
  check();
}

export function facts(): Facts {
  const p = getProfile();
  const ut = getUT();
  const kickLevels = Object.values(p.kickLevels ?? {}).filter((k) => k.passed).length;
  const t = p.trophies;
  return {
    ...saved.counters,
    matches: p.stats.matches,
    wins: p.stats.wins,
    tries: p.stats.tries,
    tackles: p.stats.tackles,
    trophies: t.championship + t.worldCup + t.seasons + (t.league ?? 0) + (t.prem ?? 0),
    kickLevels,
    cards: ut.cards.length,
    utRating: 0,
    sbcs: Object.values(ut.sbc).reduce((a, b) => a + b, 0),
    evoLevels: ut.cards.reduce((a, c) => a + (c.evo?.level ?? 0), 0),
    rivalsBest: ut.started ? ut.rivals.best : 10,
    championsWins: ut.champions.wins,
    draftWins: ut.draft?.wins ?? 0,
    momentStars: Object.values(ut.moments).reduce((a, b) => a + b, 0),
    friends: getOnline().friends.length,
    tutorial: p.tutorial?.done ? 1 : 0,
    legendWins: saved.legend ?? {},
  };
}
/** after every match: streaks, per-match bests and the scoreline achievements */
export function noteMatch(r: { us: number; them: number; tries: number; tackles: number; conversions: number; dropGoals: number; penalties: number; trailedAtHalf?: boolean; sevens?: boolean; legendAs?: string }) {
  const c = saved.counters;
  const won = r.us > r.them;
  if (won && r.legendAs) {
    saved.legend = saved.legend ?? {};
    saved.legend[r.legendAs] = (saved.legend[r.legendAs] ?? 0) + 1;
  }
  c.curStreak = won ? c.curStreak + 1 : 0;
  c.bestStreak = Math.max(c.bestStreak, c.curStreak);
  c.maxTriesMatch = Math.max(c.maxTriesMatch, r.tries);
  c.maxTacklesMatch = Math.max(c.maxTacklesMatch, r.tackles);
  c.maxScore = Math.max(c.maxScore, r.us);
  if (won) c.biggestWin = Math.max(c.biggestWin, r.us - r.them);
  if (r.them === 0) c.cleanSheets++;
  if (won && r.trailedAtHalf) c.comebacks++;
  if (won && r.sevens) c.sevensWins++;
  c.conversions += r.conversions;
  c.dropGoals += r.dropGoals;
  c.penaltiesKicked += r.penalties;
  persist();
  check();
}

export function tierOf(a: Achievement, f: Facts): Tier | null {
  const v = a.value(f);
  const meets = (t: number) => (a.low ? v > 0 && v <= t : v >= t);
  return meets(a.tiers[2]) ? 'gold' : meets(a.tiers[1]) ? 'silver' : meets(a.tiers[0]) ? 'bronze' : null;
}
const RANK: Record<Tier, number> = { bronze: 1, silver: 2, gold: 3 };

type Listener = (a: Achievement, t: Tier) => void;
const listeners = new Set<Listener>();
export function onUnlock(fn: Listener) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** compare against what's unlocked; announce anything new; share the best ones online */
export function check() {
  const f = facts();
  const fresh: [Achievement, Tier][] = [];
  for (const a of ACHIEVEMENTS) {
    const t = tierOf(a, f);
    if (!t) continue;
    const had = saved.unlocked[a.id];
    if (!had || RANK[t] > RANK[had]) {
      saved.unlocked[a.id] = t;
      fresh.push([a, t]);
    }
  }
  if (!fresh.length) return;
  persist();
  for (const [a, t] of fresh) for (const l of listeners) l(a, t);
  void shareTop().catch(() => {});
}

export function topAchievements(unlocked = saved.unlocked, n = 3) {
  return Object.entries(unlocked)
    .sort((a, b) => RANK[b[1]] - RANK[a[1]])
    .slice(0, n)
    .map(([id, tier]) => ({ id, tier }));
}
async function shareTop() {
  if (getOnline().status !== 'ready') return;
  await updateProfile({ achievements: topAchievements(saved.unlocked, 3) as { id: string; tier: string }[] });
}
export const achievementById = (id: string) => ACHIEVEMENTS.find((a) => a.id === id);
