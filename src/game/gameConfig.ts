/**
 * Try Line tuning numbers, in one place. Units are metres, seconds and m/s.
 * Change a value here and it changes everywhere the engine uses it.
 *
 * Per-difficulty numbers are in ./difficulty.ts.
 */
import { byLevel } from './difficulty';

export const CFG = {
  /** Running. Top speed = base + pace/100 * perPace, then the multipliers below. */
  run: {
    base: 4.6,
    perPace: 2.4, // average back ~6.3 m/s, a flyer ~7m/s
    carrierMult: 0.97, // the ball slows you a touch
    userMult: 1.04, // the player you control is a little quicker than his twin on CPU
    sprintMult: 1.24,
    tiredFloor: 0.85, // below half stamina, pace drops to this share of full
  },
  /** Stamina, as a 0..1 tank per second. */
  stamina: {
    sprintDrain: 0.14,
    chaseDrain: 0.1, // holding TACKLE to chase the carrier
    userRecover: 0.12,
    aiRecover: 0.08,
  },
  /** How close a defender has to be for a tackle to fire. */
  tackle: {
    /** pressing TACKLE */
    userPress: byLevel('userPress'),
    /** holding TACKLE: fires automatically on arrival (a touch shorter than a press) */
    userHold: byLevel('userHold'),
    /** CPU defenders */
    cpu: 1.05,
  },
  /** Longest carry of each kick at full power. */
  kickMax: { punt: 60, box: 38, grubber: 32, chip: 20, high: 44, touch: 62, cross: 50 },
  grubber: { vy: 3.2, restitution: 0.45, keep: 0.8, friction: 1.0 },
  replaySpeed: 0.45,
  /** How often replays play (seconds are match-engine seconds, roughly real seconds). */
  replays: {
    minGap: 120, // never two replays within this many seconds
    userTry: 0.33, // your tries after the first one
    cpuTry: 0.12, // CPU tries
    hitGap: 180, // big-hit replays at most this often
    hitChance: 0.2, // chance a big hit gets one
  },
  /**
   * Difficulty tables: all the numbers live in ./difficulty.ts (one row per level, commented).
   * These keep the old names the engine reads.
   */
  difficulty: {
    cpuRating: byLevel('statBoost'),
    simEdge: byLevel('simEdge'),
    cpuLineSpeed: byLevel('lineSpeed'),
    userAssist: byLevel('userAssist'),
    userPassError: byLevel('passError'),
    cpuChargers: byLevel('chargers'),
    cpuRuckSteal: byLevel('ruckSteal'),
    cpuRuckOffside: byLevel('ruckOffside'),
    cpuMaulPush: byLevel('maulPush'),
    cpuScrumPush: byLevel('scrumPush'),
    cpuGoalKick: byLevel('goalKick'),
    userGoalKickError: byLevel('userGoalKickError'),
  },

  /** Every prompt answers itself if the player does nothing (seconds of unpaused play). */
  prompts: {
    pickJumper: 4,
    timing: 8,
    guess: 6,
    placeKick: 20,
    penaltyChoice: 15,
    kickoffAim: 8,
    penaltyTouchAim: 10,
    /** last-resort engine safety net if a blocking prompt never answers at all */
    engineWatchdog: 15,
  },
};
