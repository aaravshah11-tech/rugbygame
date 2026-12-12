import { brandName } from '../brand';
/**
 * "Beat my score" challenges. A challenge is a kind + fixed seed + config, so your friend plays
 * exactly what you played: the same kicks from the same spots in the same wind, the same Moment
 * against the same side, the same drill.
 */
import { addRp } from './rank';
import type { Go, Route } from '../App';
import type { Drill, MatchConfig } from '../game/types';
import type { MatchOutcome } from '../screens/MatchScreen';
import { getProfile } from '../state/store';
import { buildMatch, nationTeam } from '../state/teams';
import { MOMENTS } from '../ut/modes';
import { aiSquad, aiTeam } from '../ut/squad';
import { answerChallenge, challengeLink, createChallenge, getOnline, nameOf, type Challenge } from './api';
import { bump } from './achievements';
import { createElement } from 'react';
import { VsCard } from './VsCard';

export type ChallengeKind = Challenge['kind'];
export interface ChallengeSpec {
  kind: ChallengeKind;
  seed: number;
  config: { level?: string; spots?: [number, number][]; wind?: number; moment?: string; difficulty?: string; drill?: Drill; label?: string; minutes?: number; blitz?: boolean };
}

export const newSeed = () => (Math.random() * 2 ** 31) >>> 0;

export function challengeLabel(c: Pick<ChallengeSpec, 'kind' | 'config'>): string {
  if (c.kind === 'kick') return `Kicking: ${c.config.level ?? 'challenge'}`;
  if (c.kind === 'moment') return `Moment: ${MOMENTS.find((m) => m.id === c.config.moment)?.name ?? 'scenario'}`;
  if (c.kind === 'sevens') return c.config.blitz ? 'Blitz 90s: winning margin' : 'Sevens: winning margin';
  return `Drill: ${c.config.drill ?? 'skills'}`;
}
/** what the score means, for the results screen */
export const scoreUnit = (k: ChallengeKind) => (k === 'kick' ? 'kicks' : k === 'moment' ? 'points' : k === 'sevens' ? 'margin' : 'score');

/** the match config that replays this challenge exactly */
export function challengeConfig(spec: ChallengeSpec): MatchConfig {
  const p = getProfile();
  if (spec.kind === 'kick') {
    const base = buildMatch(nationTeam('ENG'), nationTeam('FRA'), true, p, 'kicking');
    return { ...base, seed: spec.seed, kickChallenge: { level: spec.config.level ?? 'Challenge', spots: spec.config.spots ?? [[30, 0]], windKmh: spec.config.wind ?? 0 }, timeOfDay: 'afternoon', weather: 'dry' };
  }
  if (spec.kind === 'drill') {
    const base = buildMatch(nationTeam('ENG'), nationTeam('FRA'), true, p, spec.config.drill ?? 'passing');
    return { ...base, seed: spec.seed, timeOfDay: 'afternoon', weather: 'dry' };
  }
  if (spec.kind === 'moment') {
    const m = MOMENTS.find((x) => x.id === spec.config.moment) ?? MOMENTS[0];
    const opp = aiSquad('moment-' + m.id, m.oppOvr);
    const base = buildMatch(nationTeam(p.lastQuick?.home ?? 'ENG'), aiTeam(opp), true, p);
    return {
      ...base,
      seed: spec.seed,
      difficulty: (spec.config.difficulty as MatchConfig['difficulty']) ?? 'medium',
      challenge: { id: m.id, title: m.name, ...m.challenge },
      timeOfDay: 'afternoon',
      weather: 'dry',
      competition: 'club',
    };
  }
  // sevens: same teams, same seed; score = winning margin (+100 so losses still rank)
  const base = buildMatch(nationTeam('FIJ'), nationTeam('NZL'), true, p);
  if (spec.config.blitz) return { ...base, seed: spec.seed, sevens: true, blitz: true, halfMinutes: 0.75, rules: 'arcade', difficulty: 'medium', timeOfDay: 'night' };
  return { ...base, seed: spec.seed, sevens: true, halfMinutes: spec.config.minutes ?? 3, difficulty: 'medium', timeOfDay: 'night' };
}

/** the score a finished challenge is judged on */
export function momentScore(us: number, them: number, done: boolean) {
  return done ? 100 + Math.max(0, us - them) : Math.max(0, us - them);
}

/** Send a challenge: in-app to a friend, or as a link for the group chat. */
export async function sendChallenge(spec: ChallengeSpec, score: number, to: string | null, parent: string | null = null): Promise<{ id: string; link: string }> {
  const c = await createChallenge(to, spec.kind, spec.seed, spec.config as Record<string, unknown>, score, parent);
  bump('challengesSent');
  return { id: c.id, link: challengeLink(c.id) };
}

/** Share sheet (group chat) or copy the link. */
export async function shareLink(link: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (navigator.share) {
      await navigator.share({ title: `${brandName()} challenge`, text, url: link });
      return 'shared';
    }
  } catch {
    /* cancelled: fall back to copy */
  }
  try {
    await navigator.clipboard.writeText(link);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/**
 * The result card actions after a challengeable game: "Challenge a friend" opens the picker in
 * the Online hub with the spec and your score ready to send.
 */
export function challengeActions(go: Go, spec: ChallengeSpec, score: number): MatchOutcome['actions'] {
  if (getOnline().status !== 'ready') return [];
  pending = { spec, score, parent: null };
  return [{ label: 'Challenge a friend', primary: true, run: () => go({ name: 'online', tab: 'challenges' }) }];
}

/** a challenge waiting to be sent from the hub (set by the result card) */
export let pending: { spec: ChallengeSpec; score: number; parent: string | null } | null = null;
export const clearPending = () => (pending = null);
export const setPending = (p: typeof pending) => (pending = p);

/** Play a challenge you were sent; when it ends, the score is answered on the server. */
export function playChallenge(go: Go, c: Challenge, back: Route) {
  const spec: ChallengeSpec = { kind: c.kind, seed: c.seed, config: c.config as ChallengeSpec['config'] };
  const cfg = challengeConfig(spec);
  const finish = async (score: number) => {
    try {
      const r = await answerChallenge(c.id, score);
      if (score > c.from_score) bump('challengesWon');
      return r;
    } catch {
      return null;
    }
  };
  const result = (mine: number): MatchOutcome => {
    void finish(mine);
    const theirs = c.from_score;
    const won = mine > theirs;
    addRp(won ? 15 : mine === theirs ? 0 : -5, 'Challenge');
    return {
      title: won ? 'Challenge won!' : mine === theirs ? 'All square' : 'Challenge lost',
      lines: [challengeLabel(spec)],
      coins: 0,
      extra: createElement(VsCard, { me: mine, them: theirs, themName: c.from_name ?? nameOf(c.from_id), meName: getOnline().me?.username ?? 'You', unit: scoreUnit(c.kind) }),
      actions: [
        {
          label: 'Rematch',
          primary: true,
          run: () => {
            pending = { spec: { ...spec, seed: newSeed() }, score: -1, parent: c.id };
            rematchTo = c.from_id;
            go({ name: 'online', tab: 'challenges' });
          },
        },
      ],
    };
  };
  if (c.kind === 'kick' || c.kind === 'drill') {
    go({ name: 'match', cfg, back, onDrillDone: (score) => result(score) });
  } else {
    go({
      name: 'match',
      cfg,
      back,
      onFinish: (r) => result(c.kind === 'moment' ? momentScore(r.userScore, r.cpuScore, r.challenge === true) : 100 + r.userScore - r.cpuScore),
    });
  }
}
/** after a rematch tap: who to send the new challenge back to */
export let rematchTo: string | null = null;
export const clearRematch = () => (rematchTo = null);

/** Play a fresh challenge yourself first (rematch / new): your score is what they must beat. */
export function playOwn(go: Go, spec: ChallengeSpec, to: string | null, parent: string | null, done: (r: { link: string } | null, score: number) => void) {
  const cfg = challengeConfig(spec);
  const end = (score: number): MatchOutcome => {
    void sendChallenge(spec, score, to, parent).then((r) => done(r, score), () => done(null, score));
    return { title: 'Challenge sent', lines: [`${challengeLabel(spec)}: you scored ${score}`, to ? 'Your friend has been sent it.' : 'Share the link with your friends.'], coins: 0 };
  };
  const back: Route = { name: 'online', tab: 'challenges' };
  if (spec.kind === 'kick' || spec.kind === 'drill') go({ name: 'match', cfg, back, onDrillDone: (s) => end(s) });
  else go({ name: 'match', cfg, back, onFinish: (r) => end(spec.kind === 'moment' ? momentScore(r.userScore, r.cpuScore, r.challenge === true) : 100 + r.userScore - r.cpuScore) });
}
