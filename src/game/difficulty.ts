/**
 * DIFFICULTY: every tuning value for the five levels, in one place.
 *
 * The CPU gets harder by playing smarter, not by being stronger: below Legend no CPU player gets
 * a stat boost. What changes per level is how good its decisions are, how fast it reacts, how
 * hard its line comes up, how much it learns from your habits, and how much timing you need.
 * Only Legend adds a small boost to CPU ratings.
 *
 * How to read the numbers: each row says which way a bigger number cuts. "x" values are
 * multipliers (1 = normal). Chances are 0..1. Distances are metres, times are seconds.
 *
 * Measure changes with:  node scripts/sim.cjs 20  (a bot plays your team, see the file).
 */
import type { Difficulty } from '../state/types';

export const LEVELS: Difficulty[] = ['easy', 'medium', 'hard', 'elite', 'legend'];

export interface LevelTuning {
  /** shown in the difficulty picker */
  label: string;
  blurb: string;

  // ---------------------------------------------------------------- CPU brain
  /** 0..1 how often the CPU picks the best option (gap, pass, kick) instead of the first that comes to mind */
  decision: number;
  /** seconds between CPU ball-carrier decisions (lower = sharper) */
  reaction: number;
  /** extra urgency for the CPU defensive line getting up (0 = jog, 0.2 = flying) */
  lineSpeed: number;
  /** CPU uses a rush defence when it suits (shoots up on the 10 / outside centre) */
  rush: boolean;
  /** 0..1 how much the CPU adapts to your habits over the last ~10 phases */
  adapt: number;
  /** 0..1 chance a second defender commits to a dangerous carrier (double tackle) */
  doubleTackle: number;
  /** 0..1 chance the CPU defence is set to stop the inside step (inside shoulder covered) */
  insideCover: number;
  /** CPU carriers' extra gear when they see space (share of the user's sprint) */
  cpuSprint: number;
  /** 0..1 chance a CPU carrier offloads in contact when a teammate is close */
  offload: number;
  /** 0..1 how well the CPU kicks: box kicks, touch under pressure, cross-field and grubbers */
  kickIQ: number;
  /** extra steal chance at the ruck when your carrier is isolated */
  jackal: number;
  /** extra steal chance when the CPU has more bodies at the breakdown (counter-ruck) */
  counterRuck: number;
  /** CPU penalty count multiplier (bigger = gives away more) */
  cpuIndiscipline: number;

  // ---------------------------------------------------------------- your skill
  /** metres around the perfect tackle distance that count as a timed tackle (bigger = easier) */
  tackleWindow: number;
  /** tackle chance bonus for a perfectly timed tackle */
  timedTackle: number;
  /** tackle chance penalty for diving in from too far / too early */
  earlyTackle: number;
  /** extra tackle chance your tacklers get (it used to be +0.08 on every level) */
  userTackleEdge: number;
  /** tackle chance the CPU's tacklers lose (it used to be -0.12 on every level) */
  cpuTackleEdge: number;
  /** flat help (+) or handicap (-) for you in tackles, breaks and fends */
  userAssist: number;
  /** x scatter on your passes (bigger = less accurate) */
  passError: number;
  /** x chance a long or floated pass under pressure is knocked on or picked off */
  passRisk: number;
  /** how quickly repeated sidesteps / hand-offs stop working (bigger = punished sooner) */
  spamDecay: number;
  /** x how much being tired hurts pace, tackling and handling */
  fatigue: number;
  /** x chance of conceding a penalty at the breakdown / for an offside or high tackle */
  userDiscipline: number;
  /** how close you need to be to the landing spot to take a high ball cleanly (m) */
  highBallReach: number;
  /** pressing TACKLE: reach (m) */
  userPress: number;
  /** holding TACKLE: reach (m) */
  userHold: number;

  // ---------------------------------------------------------------- set pieces
  /** width of the green zone on the scrum / lineout / ruck timing bars (share of the bar) */
  setPieceWindow: number;
  /** CPU scrum shove */
  scrumPush: number;
  /** CPU maul drive */
  maulPush: number;
  /** 0..1 chance the CPU collapses a maul it is losing (risks a penalty / penalty try) */
  maulCollapse: number;
  /** 0..1 how fast the CPU reads repeated lineout throws to one jumper */
  lineoutRead: number;
  /** base CPU lineout steal chance on your throw */
  lineoutSteal: number;
  /** CPU goal kicking (+ = more accurate) */
  goalKick: number;
  /** x your goal-kick error */
  userGoalKickError: number;
  /** CPU players charging your conversions */
  chargers: number;
  /** base CPU ruck steal chance */
  ruckSteal: number;
  /** chance the CPU is caught offside at your ruck (advantage to you) */
  ruckOffside: number;

  // ---------------------------------------------------------------- other
  /** added to every CPU rating: 0 except Legend */
  statBoost: number;
  /** your edge when the rest of a match is simulated (bigger = you do better) */
  simEdge: number;
  /** x coins and XP from a match */
  reward: number;
}

export const TUNING: Record<Difficulty, LevelTuning> = {
  easy: {
    label: 'Easy',
    blurb: 'Learning the game. The CPU makes simple choices, its line is slow and timing windows are wide.',
    decision: 0.42, reaction: 0.6, lineSpeed: -0.1, rush: false, adapt: 0, doubleTackle: 0, insideCover: 0.1,
    cpuSprint: 0.25, offload: 0.05, kickIQ: 0.1, jackal: 0, counterRuck: 0, cpuIndiscipline: 1.6,
    userTackleEdge: 0, cpuTackleEdge: 0.04, tackleWindow: 0.9, timedTackle: 0.12, earlyTackle: 0, userAssist: 0.05, passError: 0.35, passRisk: 0.3,
    spamDecay: 0.15, fatigue: 0.5, userDiscipline: 0.5, highBallReach: 3.6, userPress: 2.4, userHold: 2.2,
    setPieceWindow: 0.3, scrumPush: 0.55, maulPush: 0.9, maulCollapse: 0, lineoutRead: 0, lineoutSteal: 0.05,
    goalKick: -0.12, userGoalKickError: 0.6, chargers: 1, ruckSteal: -0.03, ruckOffside: 0.06,
    statBoost: -2, simEdge: 0.25, reward: 0.8,
  },
  medium: {
    label: 'Medium',
    blurb: 'A fair contest. The CPU keeps its shape, finds gaps and punishes sloppy passes now and then.',
    decision: 0.74, reaction: 0.44, lineSpeed: 0, rush: false, adapt: 0.25, doubleTackle: 0.15, insideCover: 0.35,
    cpuSprint: 0.6, offload: 0.18, kickIQ: 0.45, jackal: 0.06, counterRuck: 0.03, cpuIndiscipline: 1.15,
    userTackleEdge: -0.015, cpuTackleEdge: -0.005, tackleWindow: 0.6, timedTackle: 0.1, earlyTackle: 0.05, userAssist: 0, passError: 0.75, passRisk: 0.7,
    spamDecay: 0.35, fatigue: 0.85, userDiscipline: 0.85, highBallReach: 3.1, userPress: 1.75, userHold: 1.65,
    setPieceWindow: 0.185, scrumPush: 0.8, maulPush: 1.25, maulCollapse: 0.1, lineoutRead: 0.3, lineoutSteal: 0.1,
    goalKick: 0.03, userGoalKickError: 1.1, chargers: 2, ruckSteal: 0.03, ruckOffside: 0.03,
    statBoost: 0, simEdge: -0.05, reward: 1,
  },
  hard: {
    label: 'Hard',
    blurb: 'The CPU rushes up, covers the inside step, offloads and kicks for territory. Timing matters.',
    decision: 0.8, reaction: 0.36, lineSpeed: 0.08, rush: true, adapt: 0.55, doubleTackle: 0.35, insideCover: 0.6,
    cpuSprint: 0.85, offload: 0.32, kickIQ: 0.75, jackal: 0.12, counterRuck: 0.06, cpuIndiscipline: 1,
    userTackleEdge: -0.01, cpuTackleEdge: 0, tackleWindow: 0.45, timedTackle: 0.09, earlyTackle: 0.1, userAssist: -0.04, passError: 0.9, passRisk: 1,
    spamDecay: 0.55, fatigue: 1, userDiscipline: 1, highBallReach: 2.7, userPress: 1.6, userHold: 1.5,
    setPieceWindow: 0.15, scrumPush: 0.88, maulPush: 1.6, maulCollapse: 0.2, lineoutRead: 0.6, lineoutSteal: 0.14,
    goalKick: 0.06, userGoalKickError: 1.25, chargers: 3, ruckSteal: 0.05, ruckOffside: 0.02,
    statBoost: 0, simEdge: -0.15, reward: 1.3,
  },
  elite: {
    label: 'Elite',
    blurb: 'Test-match rugby. The CPU reads your habits, double-tackles your best runners and wins the breakdown.',
    decision: 0.88, reaction: 0.3, lineSpeed: 0.14, rush: true, adapt: 0.8, doubleTackle: 0.55, insideCover: 0.8,
    cpuSprint: 1, offload: 0.42, kickIQ: 0.9, jackal: 0.18, counterRuck: 0.1, cpuIndiscipline: 0.85,
    userTackleEdge: -0.03, cpuTackleEdge: -0.02, tackleWindow: 0.32, timedTackle: 0.08, earlyTackle: 0.14, userAssist: -0.08, passError: 1.05, passRisk: 1.25,
    spamDecay: 0.75, fatigue: 1.15, userDiscipline: 1.15, highBallReach: 2.4, userPress: 1.4, userHold: 1.3,
    setPieceWindow: 0.1, scrumPush: 0.98, maulPush: 1.9, maulCollapse: 0.3, lineoutRead: 0.85, lineoutSteal: 0.18,
    goalKick: 0.1, userGoalKickError: 1.45, chargers: 3, ruckSteal: 0.08, ruckOffside: 0.008,
    statBoost: 0, simEdge: -0.28, reward: 1.7,
  },
  legend: {
    label: 'Legend',
    blurb: 'The best side in the world on its best day. Everything Elite does, faster, plus a small edge in every rating.',
    decision: 0.97, reaction: 0.22, lineSpeed: 0.18, rush: true, adapt: 1, doubleTackle: 0.7, insideCover: 0.92,
    cpuSprint: 1, offload: 0.5, kickIQ: 1, jackal: 0.22, counterRuck: 0.14, cpuIndiscipline: 0.7,
    userTackleEdge: -0.04, cpuTackleEdge: -0.03, tackleWindow: 0.24, timedTackle: 0.08, earlyTackle: 0.18, userAssist: -0.1, passError: 1.15, passRisk: 1.45,
    spamDecay: 0.95, fatigue: 1.3, userDiscipline: 1.3, highBallReach: 2.2, userPress: 1.3, userHold: 1.2,
    setPieceWindow: 0.075, scrumPush: 1.05, maulPush: 2.1, maulCollapse: 0.35, lineoutRead: 1, lineoutSteal: 0.22,
    goalKick: 0.14, userGoalKickError: 1.6, chargers: 4, ruckSteal: 0.1, ruckOffside: 0.004,
    statBoost: 4, simEdge: -0.42, reward: 2.2,
  },
};

/** Optional "Adaptive" setting: a small nudge after each match, kept between these. */
export const ADAPTIVE = {
  /** how far one match moves the nudge (wins push it up, losses down; big margins count more) */
  step: 0.06,
  max: 0.25,
  /** how the nudge scales a level's values: + makes the CPU sharper and your windows tighter */
  scale: { decision: 0.25, lineSpeed: 0.08, tackleWindow: -0.25, setPieceWindow: -0.25, userAssist: -0.08 },
};

/** The tuning for a level, with the adaptive nudge (−max..max) applied. */
export function tuningFor(level: Difficulty, nudge = 0): LevelTuning {
  const t = TUNING[level] ?? TUNING.medium;
  if (!nudge) return t;
  const n = Math.max(-ADAPTIVE.max, Math.min(ADAPTIVE.max, nudge));
  const s = ADAPTIVE.scale;
  return {
    ...t,
    decision: Math.max(0, Math.min(1, t.decision + n * s.decision)),
    lineSpeed: t.lineSpeed + n * s.lineSpeed,
    tackleWindow: t.tackleWindow * (1 + n * s.tackleWindow),
    setPieceWindow: t.setPieceWindow * (1 + n * s.setPieceWindow),
    userAssist: t.userAssist + n * s.userAssist,
  };
}

/** Value of one tuning field for every level (for the CFG tables). */
export function byLevel<K extends keyof LevelTuning>(k: K): Record<Difficulty, LevelTuning[K]> {
  return Object.fromEntries(LEVELS.map((l) => [l, TUNING[l][k]])) as Record<Difficulty, LevelTuning[K]>;
}
