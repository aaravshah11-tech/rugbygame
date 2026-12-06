/**
 * Challenge goals: two bonus objectives per match, shown on the kick-off card and ticked off on the
 * full-time card. Each one pays extra coins, scaled by the level's reward multiplier.
 * Picked from the match seed, so a rematch gets new ones. Normal matches only (not drills, Rumble,
 * Blitz, live 1v1 or daily challenges).
 */
import type { EngineResult, MatchConfig } from './types';
import { TUNING } from './difficulty';

export interface MatchGoal {
  id: string;
  text: string;
  /** coins before the level multiplier */
  coins: number;
  done: (r: EngineResult) => boolean;
}

const margin = (r: EngineResult) => r.userScore - r.cpuScore;

/** the pool: [goal, levels it suits] */
const POOL: [MatchGoal, 'any' | 'hardPlus' | 'easyMed'][] = [
  [{ id: 'win10', text: 'Win by 10 points or more', coins: 150, done: (r) => margin(r) >= 10 }, 'any'],
  [{ id: 'win20', text: 'Win by 20 points or more', coins: 200, done: (r) => margin(r) >= 20 }, 'easyMed'],
  [{ id: 'tries3', text: 'Score 3 tries', coins: 150, done: (r) => r.userTries >= 3 }, 'any'],
  [{ id: 'tries2', text: 'Score 2 tries', coins: 120, done: (r) => r.userTries >= 2 }, 'hardPlus'],
  [{ id: 'notries', text: 'Don’t concede a try', coins: 180, done: (r) => r.cpuTries === 0 }, 'any'],
  [{ id: 'tackles', text: 'Make 15 tackles', coins: 100, done: (r) => r.user.tackles >= 15 }, 'any'],
  [{ id: 'convs', text: 'Kick 2 conversions', coins: 100, done: (r) => r.user.conversions >= 2 }, 'any'],
  [{ id: 'passes', text: 'Complete 25 passes', coins: 100, done: (r) => r.user.passes >= 25 }, 'any'],
  [{ id: 'discipline', text: 'Concede 4 penalties or fewer', coins: 120, done: (r) => !!r.match && r.match.penalties[0] <= 4 }, 'any'],
  [{ id: 'nomiss', text: 'Miss 8 tackles or fewer', coins: 140, done: (r) => !!r.match && r.match.missed[0] <= 8 }, 'hardPlus'],
  [{ id: 'possession', text: 'Win the possession battle', coins: 100, done: (r) => !!r.match && r.match.possession[0] > r.match.possession[1] }, 'any'],
  [{ id: 'win', text: 'Win the match', coins: 120, done: (r) => margin(r) > 0 }, 'hardPlus'],
];

export function goalsEnabled(cfg: MatchConfig) {
  return !cfg.drill && !cfg.challenge && !cfg.live && !cfg.rumble && !cfg.blitz && !cfg.kickChallenge;
}

/** two goals for this match (stable for its seed) */
export function matchGoals(cfg: MatchConfig): MatchGoal[] {
  if (!goalsEnabled(cfg)) return [];
  const hardPlus = cfg.difficulty === 'hard' || cfg.difficulty === 'elite' || cfg.difficulty === 'legend';
  const fit = POOL.filter(([, k]) => k === 'any' || (k === 'hardPlus') === hardPlus).map(([g]) => g);
  let s = (cfg.seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
  const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 4294967296);
  const a = fit.splice(Math.floor(next() * fit.length), 1)[0];
  const b = fit.splice(Math.floor(next() * fit.length), 1)[0];
  return [a, b];
}

export const goalCoins = (g: MatchGoal, cfg: MatchConfig) => Math.round(g.coins * TUNING[cfg.difficulty].reward);
