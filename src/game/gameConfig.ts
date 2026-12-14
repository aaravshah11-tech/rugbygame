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
    /** stamina lost per tackle (carrier; the tackler 80%; big hits x1.8) */
    contactDrain: 0.05,
    /** extra knock-on chance in contact at empty stamina (x(1 + this)) */
    tiredKnockOn: 0.9,
  },
  /** Replacements and injuries (Gameplay 2.0) */
  subs: {
    /** no auto-subs before this match minute */
    fromMin: 45,
    /** props and the 9 come off for fresh legs after this minute */
    impactMin: 55,
    /** a player this tired comes off (if there's a sub left) */
    tiredBelow: 0.42,
    /** injury chance per tackle (x3 on a big hit) */
    injuryChance: 0.004,
  },
  /**
   * Gameplay 2.0 feel: momentum, responsiveness and passing under pressure.
   * Acceleration is "how much of the gap to the wanted velocity closes per second".
   */
  feel: {
    accel: 7.5, // speeding up (scaled by the player's acceleration stat: wingers ~1.25x, props ~0.8x)
    decel: 9.5, // slowing down
    userAccelMult: 1.3, // the player under your thumb answers faster than the AI (never sluggish)
    userTurnMult: 0.6, // ...and loses less speed in a sharp cut
    turnStart: 0.6, // radians of change before a turn starts to bleed speed
    pressureNear: 1.45, // pass error with a defender within 2.6 m
    pressureClose: 2.3, // ...within 1.3 m (in his face)
    tiredPassErr: 0.6, // extra pass error at empty stamina
    proPassErr: 1.3, // Pro controls: no assist on your passes
    /** sidestep: plant time (s), speed kept while planted, sideways burst (m/s), snap acceleration */
    stepPlant: 0.09,
    stepPlantSlow: 0.55,
    stepBurst: 8,
    stepAcc: 22,
    passHoldLong: 0.2, // seconds PASS must be held to throw it long (fires at once, no waiting for release)
    doubleTapWindow: 0.26, // seconds after a pass for a second tap to turn it into a skip pass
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
  /** Gameplay 2.0 contact: which tackle you get and how often it says so. */
  contact: {
    /** a front-on hit this soon (s) after the catch is a smother: ball and man wrapped up */
    smotherWindow: 0.55,
    /** a smothered carrier held up on his feet, a maul forms */
    smotherMaul: 0.35,
    /** chance a passive front-on tackle is a chop round the legs (scaled by tackling / 80) */
    chopChance: 0.4,
    /** chance the tackle type flashes up on screen (your tackles, and tackles on you) */
    labelChance: 0.55,
    /** speed (m/s) a fended-off tackler is shoved back at */
    fendShove: 3.4,
    /** big hits: tackler rating and combined speed needed, then this chance (more at real pace) */
    bigHitRating: 76,
    bigHitSpeed: 8,
    bigHitChance: 0.16,
  },
  /**
   * Match balance (Gameplay 2.0, tuned with scripts/sim.cjs: AI v AI, 5-minute halves).
   * Real-rugby targets: 20-35 points and 2-5 tries a team, a tackle success rate around 85%.
   */
  balance: {
    /** base chance a tackle sticks before ratings, timing and fatigue */
    tackleBase: 0.62,
    /** seconds a ruck takes to form before the 9 can play it (quicker = more phases) */
    ruckDur: 1.6,
    /** tackled this close (m) to the line, he can reach out and score */
    reachTry: 2,
    /** speed a carrier keeps through a broken tackle */
    brokenKeep: 0.92,
    /** tackles are this much less likely to stick within 5 m of the line */
    lineDrive: 0.15,
    /** a driving maul in the opposition 22: extra speed (m/s) and extra time (s) */
    maulRedZoneDrive: 0.7,
    maulRedZoneTime: 1.6,
    reachTryChance: 0.7,
    /** chance of a penalty at each ruck (either side; x the rules strictness) */
    ruckPenalty: 0.07,
    /** chance a scrum going backwards collapses for a penalty */
    scrumPenalty: 0.3,
  },
  /** Crowd, shouts and weather (Gameplay 2.0) */
  atmos: {
    /** pace on a wet pitch */
    rainPace: 0.96,
    /** crowd level during a place kick (hushed) */
    placeKickHush: 0.02,
    /** extra crowd when the home side is attacking near the line */
    homeAttack: 0.25,
    /** seconds between player shouts */
    shoutGap: 1.6,
  },
  /** Gameplay 2.0 kicking */
  kicking: {
    /** a chaser this close (m) to the ball as it comes down contests it in the air */
    contestR: 1.7,
    /** the chaser's handicap in the contest (the catcher sees it all the way) */
    chaserPenalty: 12,
    /** seconds the opposition can't tackle a player who has called a mark */
    markHold: 2.2,
  },
  /** Gameplay 2.0 referee */
  referee: {
    /** share of high tackles that are a yellow card (after the TMO) */
    highYellow: 0.25,
    /** share that are a red (doubled on a dominant hit) */
    highRed: 0.05,
  },
  /** Try finishes: how the scorer gets the ball down. */
  tryFinish: {
    /** |z| beyond this is a corner finish */
    cornerZ: 26,
    /** a defender within this (m) means he's forced over under pressure */
    pressureR: 2.6,
    /** faster than this (m/s) he dives and slides in */
    diveSpeed: 6.2,
  },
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
