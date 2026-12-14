/**
 * The CPU's game sense: it remembers how you have been playing (last ~10 phases), finds the
 * gaps in your line, picks its kicks, manages the scoreboard and decides what to do with a
 * penalty. All the "how much" numbers come from the level's tuning (eng.dc, see ../difficulty.ts).
 */
import type { MatchEngine } from '../engine';
import { FIELD } from '../field';
import { clamp, rand } from '../../util/rng';
import { aimTo } from './ball';
import { dirOf, dist, other } from './shared';
import type { P, Side } from './shared';

// ---------------------------------------------------------------- your habits
export interface PhaseNote {
  wide: boolean;
  inside: boolean;
  kick: boolean;
}

export interface Habits {
  /** the phase being played now */
  cur: PhaseNote;
  /** the last 10 finished phases (oldest first) */
  last: PhaseNote[];
  /** jumpers you threw to at your last lineouts */
  lineout: string[];
  /** ball carrier's x at the start of this phase (for "went wide") */
  originZ: number;
}

export const newHabits = (): Habits => ({ cur: { wide: false, inside: false, kick: false }, last: [], lineout: [], originZ: 0 });

/** Share of the last phases (0..1) where you did this. Needs a few phases before it means anything. */
export function habit(eng: MatchEngine, k: keyof PhaseNote): number {
  const h = eng.habits;
  const n = h.last.length;
  if (n < 3) return 0;
  return h.last.filter((p) => p[k]).length / n;
}

/** A phase ended (ruck, set piece, turnover): file what you did in it. */
export function endPhase(eng: MatchEngine, z = eng.ball.z) {
  const h = eng.habits;
  const c = h.cur;
  if (c.wide || c.inside || c.kick || eng.ball.lastSide === 0) {
    h.last.push(c);
    if (h.last.length > 10) h.last.shift();
  }
  h.cur = { wide: false, inside: false, kick: false };
  h.originZ = z;
}

export function notePass(eng: MatchEngine, passer: P, target: P) {
  if (passer.side !== 0) return;
  if (Math.abs(target.z - eng.habits.originZ) > 14 || dist(passer.x, passer.z, target.x, target.z) > 12) eng.habits.cur.wide = true;
}

/** A user sidestep: "inside" means back towards where the phase started (the ruck side). */
export function noteStep(eng: MatchEngine, c: P) {
  if (c.side !== 0) return;
  const o = eng.nearestOpponent(c, 12);
  c.stepGap = o ? dist(o.x, o.z, c.x, c.z) : 12;
  const towardOrigin = Math.sign(eng.habits.originZ - c.z) === Math.sign(c.sideDir);
  if (towardOrigin) eng.habits.cur.inside = true;
  // repeated steps / fends stop working (see spamFactor)
  eng.spam.step += 1;
}

export function noteKick(eng: MatchEngine, p: P) {
  if (p.side === 0) eng.habits.cur.kick = true;
}

export function noteLineout(eng: MatchEngine, jumper: string) {
  const l = eng.habits.lineout;
  l.push(jumper);
  if (l.length > 4) l.shift();
}

/** 1 = a fresh move works fully; drops towards 0.25 when the same move is spammed. */
export function spamFactor(eng: MatchEngine, k: 'step' | 'fend'): number {
  return clamp(1 - Math.max(0, eng.spam[k] - 1) * 0.3 * eng.dc.spamDecay, 0.25, 1);
}

export function tickSpam(eng: MatchEngine, dt: number) {
  // half-life of about 4 seconds
  const k = Math.pow(0.5, dt / 4);
  eng.spam.step *= k;
  eng.spam.fend *= k;
}

// ---------------------------------------------------------------- reading the game
/** Minutes left in the match (0..80 scale), and the CPU's lead. */
export function scoreState(eng: MatchEngine, side: Side) {
  const played = (eng.half - 1) * 2400 + eng.gameSec;
  const minsLeft = Math.max(0, (4800 - played) / 60);
  const lead = eng.score[side] - eng.score[other(side)];
  return { minsLeft, lead, late: minsLeft < 15, veryLate: minsLeft < 6 };
}

/** Is this carrier dangerous enough to send two defenders at? */
export function dangerous(eng: MatchEngine, c: P): boolean {
  const broken = eng.lineBreakFrom !== null;
  return broken || c.r.pace >= 86 || c.r.strength >= 90 || (c.num <= 8 && c.r.strength >= 85 && FIELD.tryX - c.x * dirOf(c.side) < 15);
}

/**
 * Where should the carrier run? Looks a few metres ahead and picks the lateral line with the
 * most room between defenders (a gap), with a small cost for running across the field.
 * Returns a z to steer to, or null if nothing beats running straight.
 */
export function findGap(eng: MatchEngine, c: P): number | null {
  const d = dirOf(c.side);
  const opp = eng.teams[other(c.side)].filter((o) => o.state === 'free' && (o.x - c.x) * d > -1 && (o.x - c.x) * d < 16);
  if (!opp.length) return c.z;
  let best = c.z;
  let bestScore = -1e9;
  for (let off = -10; off <= 10; off += 2) {
    const z = clamp(c.z + off, -32, 32);
    const px = c.x + d * 6;
    let room = 99;
    for (const o of opp) room = Math.min(room, dist(o.x + o.vx * 0.4, o.z + o.vz * 0.4, px, z));
    const score = Math.min(room, 9) - Math.abs(off) * 0.18 - (Math.abs(z) > 29 ? 3 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = z;
    }
  }
  return best;
}

/** A teammate in space we could pass to (nobody within 4m of him), if there is one. */
export function supportInSpace(eng: MatchEngine, c: P, maxDist = 16): P | null {
  const d = dirOf(c.side);
  let best: P | null = null;
  let bs = -1;
  for (const p of eng.teams[c.side]) {
    if (p === c || p.state !== 'free') continue;
    const back = (c.x - p.x) * d; // must be level or behind
    const dd = dist(p.x, p.z, c.x, c.z);
    if (back < -0.3 || dd > maxDist || dd < 2) continue;
    let room = 99;
    for (const o of eng.teams[other(c.side)]) if (o.state === 'free') room = Math.min(room, dist(o.x, o.z, p.x, p.z));
    if (room > 4 && room > bs) {
      bs = room;
      best = p;
    }
  }
  return best;
}

/** A close support runner for an offload (within 3.5m, not ahead of the ball). */
export function offloadTarget(eng: MatchEngine, c: P): P | null {
  const d = dirOf(c.side);
  let best: P | null = null;
  let bd = 3.5;
  for (const p of eng.teams[c.side]) {
    if (p === c || p.state !== 'free') continue;
    if ((p.x - c.x) * d > 0.5) continue;
    const dd = dist(p.x, p.z, c.x, c.z);
    if (dd < bd) {
      bd = dd;
      best = p;
    }
  }
  return best;
}

/** dirHint for doPass that sends the ball towards world-z side `s` (±1). */
export const passHint = (eng: MatchEngine, s: number): -1 | 1 => (Math.sign(s || 1) * eng.camRightSign() > 0 ? 1 : -1);

// ---------------------------------------------------------------- kicking
/**
 * The CPU's kicking game from hand. Returns true if it kicked.
 * Box kicks from the base in its own half, touch under pressure in its own 22, cross-field kicks
 * when your wingers are narrow, grubbers in behind a flat (rushing) line, territory when ahead.
 */
export function cpuKickChoice(eng: MatchEngine, c: P, atBase: boolean, pressure: number): boolean {
  const iq = eng.dc.kickIQ;
  if (iq <= 0 || c.side !== 1) return false;
  const d = dirOf(c.side);
  const ownDist = FIELD.tryX + c.x * d; // metres from our own try line
  const toLine = FIELD.tryX - c.x * d;
  const { lead, late, veryLate } = scoreState(eng, c.side);
  // chasing the game late on: keep the ball
  if (late && lead < 0) return false;
  const territory = lead > 0 && late ? 1.8 : lead > 7 ? 1.3 : 1;
  const st = eng.style[c.side];
  const kickK = { low: 0.6, balanced: 1, territory: 1.5 }[eng.tac[c.side].kicking] * st.kick;
  const user = eng.teams[other(c.side)].filter((p) => p.state === 'free');
  const fb = user.find((p) => p.num === 15);
  const kicker = c.num === 9 || c.num === 10 || c.num === 15 || c.num === 12;

  // run the clock down: ahead in the last minutes, kick it long and dead
  if (veryLate && lead > 0 && lead <= 7 && kicker && ownDist < 60 && rand.chance(0.3 * iq)) {
    kickFor(eng, c, 'touch', c.x + d * 30, (c.z >= 0 ? 1 : -1) * (FIELD.halfW + 2));
    return true;
  }
  // under pressure in our own 22: find touch
  if (ownDist < 24 && pressure < 4 && rand.chance(0.55 * iq * kickK)) {
    kickFor(eng, c, 'touch', c.x + d * 26, (c.z >= 0 ? 1 : -1) * (FIELD.halfW + 2));
    eng.say('Kicked to touch', 'info');
    return true;
  }
  // box kick from the base in our own half
  if (atBase && ownDist < 50 && rand.chance(0.12 * iq * kickK * territory)) {
    kickFor(eng, c, 'box', c.x + d * 24, c.z + rand.range(-5, 5));
    eng.say('Box kick', 'info');
    return true;
  }
  if (!kicker || atBase) return false;
  // territory from our own half when nothing is on
  if (ownDist < 45 && pressure < 7 && rand.chance(0.18 * iq * kickK * territory)) {
    const deep = fb ? Math.abs(fb.z - c.z) > 12 || (fb.x - c.x) * d < 20 : true;
    kickFor(eng, c, 'punt', c.x + d * (deep ? 42 : 34), clamp((fb ? -Math.sign(fb.z || 1) : 1) * 18, -28, 28));
    return true;
  }
  if (toLine < 34 && toLine > 6) {
    // cross-field: your winger on the far side is narrow, the corner is empty
    const far = c.z >= 0 ? -1 : 1;
    const wideMan = user.reduce((m, p) => Math.max(m, p.z * far), -99);
    if (wideMan < FIELD.halfW - 12 && rand.chance(0.16 * iq * st.kickPlay)) {
      kickFor(eng, c, 'cross', d * (FIELD.tryX - 4), far * (FIELD.halfW - 4));
      eng.say('Cross-field kick!', 'bad');
      return true;
    }
    // chip over a rushing line: defenders up flat and close, the space in behind is empty
    const rushers = user.filter((p) => (p.x - c.x) * d > 1 && (p.x - c.x) * d < 7 && Math.abs(p.z - c.z) < 10).length;
    const behind = user.some((p) => (p.x - c.x) * d > 9 && Math.abs(p.z - c.z) < 18);
    if (rushers >= 2 && !behind && rand.chance(0.12 * iq * st.kickPlay)) {
      kickFor(eng, c, 'chip', c.x + d * 11, c.z + rand.range(-2, 2));
      eng.say('Chip over the top!', 'bad');
      return true;
    }
    // grubber in behind a flat line with nobody sweeping
    const line = user.filter((p) => (p.x - c.x) * d > 0 && (p.x - c.x) * d < 6).length;
    const sweep = user.some((p) => (p.x - c.x) * d > 10);
    if (line >= 2 && !sweep && rand.chance(0.22 * iq * st.kickPlay)) {
      kickFor(eng, c, 'grubber', c.x + d * Math.min(toLine + 4, 18), c.z);
      eng.say('Grubber!', 'bad');
      return true;
    }
  }
  return false;
}

function kickFor(eng: MatchEngine, c: P, type: 'touch' | 'box' | 'punt' | 'cross' | 'grubber' | 'chip', tx: number, tz: number) {
  const aim = aimTo(eng, c.side, c.x, c.z, tx, tz);
  const D = dist(c.x, c.z, tx, tz);
  eng.atBaseT = -1;
  eng.kickTo(c, D, aim, type);
}

// ---------------------------------------------------------------- penalties
export type CpuPenaltyChoice = 'goal' | 'touch' | 'tap';
/** Corner or posts? Takes the three when it matters, goes for the corner when it needs a try. */
export function cpuPenaltyChoice(eng: MatchEngine, side: Side, canKick: boolean, goalDist: number, toLine: number): CpuPenaltyChoice {
  const { lead, late, veryLate, minsLeft } = scoreState(eng, side);
  const smart = rand.chance(eng.dc.decision);
  if (!smart) return canKick && (goalDist < 40 || lead >= 0) ? 'goal' : toLine < 25 ? (rand.chance(0.3) ? 'tap' : 'touch') : 'touch';
  // behind by more than a score late: points from the boot don't help, go for the try
  if (late && lead < -3) return toLine < 8 && veryLate ? 'tap' : 'touch';
  // a kick that levels it or takes the lead late on
  if (late && lead <= 0 && lead >= -3 && canKick && goalDist < 45) return 'goal';
  // ahead: keep the scoreboard ticking
  if (lead > 0 && canKick && goalDist < 42 * Math.min(1.1, eng.style[side].posts)) return 'goal';
  // kicking sides take the three from further out
  if (canKick && goalDist < 30 && rand.chance(0.6 * (eng.style[side].posts - 1))) return 'goal';
  // close to the line with a dominant pack: the corner for the lineout maul
  if (toLine < 22 && minsLeft > 2 && (eng.teamStrength(side) >= eng.teamStrength(other(side)) || !canKick || rand.chance(0.3 * (eng.style[side].maul - 1)))) return 'touch';
  return canKick && goalDist < 44 ? 'goal' : 'touch';
}
