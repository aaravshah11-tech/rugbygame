/**
 * Daily & weekly events: add new ones here. Everything is seeded by date, so every friend gets
 * exactly the same challenge on the same day.
 *
 *  - kind 'daily'      : one scenario a day, best score goes on a friends leaderboard
 *  - kind 'tournament' : weekend knockout vs AI (Fri-Sun), rewards for each round reached
 *  - kind 'promo'      : limited-time event tied to the current Ultimate Team promo
 */
import { MOMENTS } from '../ut/modes';
import { currentPromo } from '../ut/packs';
import { hashString, makeRng } from '../util/rng';
import type { ChallengeSpec } from './challenges';

export interface EventReward {
  coins?: number;
  pack?: string;
}
export interface EventDef {
  id: string;
  kind: 'daily' | 'tournament' | 'promo';
  name: string;
  desc: string;
  /** when it's on (ISO dates, inclusive); daily ones are generated per day */
  from: string;
  to: string;
  /** what you play (same seed for everyone) */
  spec?: ChallengeSpec;
  /** tournament rounds: opponent rating per round and the reward for reaching the next */
  rounds?: { name: string; oppOvr: number; reward: EventReward }[];
  /** reward for taking part / the top score */
  reward?: EventReward;
  colors: [string, string];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);

/** The rotating daily challenge: kicking or a Moment, same for everyone today. */
export function dailyEvent(d = new Date()): EventDef {
  const day = iso(d);
  const rng = makeRng(hashString('daily-' + day));
  const seed = rng.int(1, 2 ** 30);
  const kicky = rng.chance(0.5);
  const spec: ChallengeSpec = kicky
    ? { kind: 'kick', seed, config: { level: 'Daily', wind: 8 + rng.int(0, 14), spots: [[30, rng.int(-20, 20)], [26, rng.int(-26, 26)], [22, rng.int(-28, 28)], [18, rng.int(-30, 30)], [14, rng.int(-24, 24)]] } }
    : { kind: 'moment', seed, config: { moment: MOMENTS[rng.int(0, MOMENTS.length - 1)].id, difficulty: 'hard' } };
  return {
    id: 'daily-' + day,
    kind: 'daily',
    name: kicky ? 'Daily Kicking' : 'Daily Moment',
    desc: kicky ? 'Five kicks in a set wind. Same kicks for all your friends today.' : `${MOMENTS.find((m) => m.id === spec.config.moment)?.name}: same scenario for everyone today.`,
    from: day,
    to: day,
    spec,
    reward: { coins: 750 },
    colors: ['#0b5e66', '#041d20'],
  };
}

/** Weekend tournament: Friday to Sunday, 4-match knockout vs AI. */
export function weekendTournament(d = new Date()): EventDef | null {
  const dow = d.getUTCDay(); // 5 Fri, 6 Sat, 0 Sun
  if (dow !== 5 && dow !== 6 && dow !== 0) return null;
  const fri = addDays(d, dow === 0 ? -2 : -(dow - 5));
  return {
    id: 'weekend-' + iso(fri),
    kind: 'tournament',
    name: 'Weekend Knockout',
    desc: 'Four rounds against tougher and tougher sides. Lose once and you are out; rewards for every round you reach.',
    from: iso(fri),
    to: iso(addDays(fri, 2)),
    rounds: [
      { name: 'Quarter-final', oppOvr: 76, reward: { coins: 2_000 } },
      { name: 'Semi-final', oppOvr: 80, reward: { coins: 4_000, pack: 'gold' } },
      { name: 'Final', oppOvr: 84, reward: { coins: 8_000, pack: 'premium' } },
      { name: 'Champions’ Shield', oppOvr: 88, reward: { coins: 15_000, pack: 'ultimate' } },
    ],
    colors: ['#6b1220', '#22060b'],
  };
}

/** Limited-time events tied to the current Ultimate Team promo (Team of the Week, etc). */
export function promoEvents(d = new Date()): EventDef[] {
  const p = currentPromo(d);
  const mon = addDays(d, -((d.getUTCDay() + 6) % 7));
  return [
    {
      id: `promo-${p.id}-${iso(mon)}`,
      kind: 'promo',
      name: `${p.name} Challenge`,
      desc: `${p.blurb}. Win the scenario on Hard for a Promo Pack with a guaranteed ${p.name} card.`,
      from: iso(mon),
      to: iso(addDays(mon, 6)),
      spec: { kind: 'moment', seed: hashString('promo-' + p.id + iso(mon)), config: { moment: MOMENTS[hashString(p.id) % MOMENTS.length].id, difficulty: 'hard' } },
      reward: { pack: 'promo' },
      colors: p.colors,
    },
    {
      id: `totw-${iso(mon)}`,
      kind: 'promo',
      name: 'Team of the Week Showdown',
      desc: 'Beat a squad of this week’s Team of the Week stars for a TOTW pack.',
      from: iso(mon),
      to: iso(addDays(mon, 6)),
      rounds: [{ name: 'Showdown', oppOvr: 87, reward: { coins: 5_000, pack: 'rare' } }],
      colors: ['#111111', '#f2c94c'],
    },
  ];
}

/** Every event that's on right now. */
export function activeEvents(d = new Date()): EventDef[] {
  return [dailyEvent(d), ...(weekendTournament(d) ? [weekendTournament(d)!] : []), ...promoEvents(d)];
}
