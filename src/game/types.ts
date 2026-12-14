import type { Kit } from '../data/nations';
import type { Player, Ratings } from '../data/players';
import type { CameraMode, CustomPlay, Difficulty, RulesMode, Tactics, Weather } from '../state/types';
import type { QualitySetting } from './view/quality';

export interface TeamSetup {
  id: string;
  name: string;
  short: string;
  kit: Kit;
  players: Player[]; // 15 starters, index = shirt - 1
  /** replacements available for substitutions */
  bench?: Player[];
  boost?: Partial<Ratings>;
}

export interface SquadLine {
  num: number;
  name: string;
  stamina: number;
  ovr: number;
  /** effective ratings (PAC STR PAS KIC TKL HAN) */
  r: Ratings;
  off: boolean;
}

export type Drill = 'passing' | 'kicking' | 'tackling' | 'setpieces' | 'tutorial';

export interface MatchConfig {
  /** your tired players are replaced automatically (Gameplay 2.0) */
  autoSubs?: boolean;
  user: TeamSetup;
  cpu: TeamSetup;
  userIsHome: boolean;
  halfMinutes: number;
  difficulty: Difficulty;
  /** Adaptive difficulty nudge for this match (-0.25..0.25) */
  adaptNudge?: number;
  camera: CameraMode;
  quality: QualitySetting;
  drill?: Drill;
  weather: Weather;
  /** kick-off time (stadium lighting); picked per fixture */
  timeOfDay?: 'afternoon' | 'golden' | 'night';
  /** 0.6 friendly .. 1 final: how full and loud the ground is */
  importance?: number;
  /** which competition / mode (picks the title sponsor) */
  competition?: import('../sponsors/manager').Competition;
  /** real-world sponsors on (default) or the made-up ones */
  realSponsors?: boolean;
  tactics: Tactics;
  rules: RulesMode;
  autoSwitch: boolean;
  /** Pro controls: passes go exactly where the joystick points (no assist), kicks use a timing meter */
  pro?: boolean;
  /** set plays the user designed */
  customPlays?: CustomPlay[];
  /** Kicking Challenge: goal kicks from these spots (x along the pitch, z across), wind in km/h; miss one and it's over */
  kickChallenge?: { level: string; spots: [number, number][]; windKmh: number };
  /** scenario overrides (daily challenges) */
  challenge?: ChallengeSetup;
  /** Sevens: 7 a side on a full pitch (Phase 10) */
  sevens?: boolean;
  /** fixed random seed: a challenge replays exactly the same wind, kicks and bounces */
  seed?: number;
  /** live 1v1: side 1 is a second human (no CPU boosts either way) */
  live?: boolean;
  /** Set Plays practice: this play runs at every ruck the user's team wins */
  practicePlay?: string;
  /** Update Day: Rugby Rumble (arcade), Blitz (90 s), a Chaos modifier, Big Heads, snow pitch, your try celebration */
  rumble?: boolean;
  blitz?: boolean;
  chaos?: string;
  bigHead?: boolean;
  snow?: boolean;
  celebration?: string;
  tackleStyle?: string;
  /** play at this team's ground instead of the home side's (Ultimate Team home stadium) */
  venue?: string;
  /** contextual tips: 'first' = first 3 matches only (the default), 'all' = always (tutorial mini match), 'off' */
  tips?: 'first' | 'all' | 'off';
}

export interface ChallengeSetup {
  id: string;
  title: string;
  /** starting score [user, cpu] */
  score?: [number, number];
  /** game seconds already played in the second half (0..2400) */
  secondHalfAt?: number;
  /** user starts with the ball at this x (metres from halfway, + = attacking) */
  startX?: number;
  /** how play starts at startX: a scrum (default) or your lineout */
  start?: 'scrum' | 'lineout';
  goal: 'win' | 'tryFromOwn22' | 'holdOut' | 'scoreTries';
  target?: number;
}

export type MiniGameKind = 'ruck' | 'scrum' | 'scrumDefend' | 'lineout' | 'lineoutDefend' | 'maul' | 'maulDefend';

export interface MiniGameRequest {
  id: number;
  kind: MiniGameKind;
  blocking: boolean;
  /** seconds the non-blocking bar stays up */
  duration: number;
  resolve: (quality: number) => void;
  onTap?: () => void;
  /** lineouts: which jumper you threw to (the CPU learns your habits) */
  onPick?: (id: string) => void;
}

export interface PlaceKickRequest {
  kind: 'conversion' | 'penalty' | 'drill';
  distance: number;
  /** wind relative to the kick direction: crosswind in km/h, + = pushes right */
  cross: number;
  /** headwind (-) / tailwind (+) km/h */
  along: number;
  windSpeed: number;
  kicker: string;
  /** seconds to take it (sevens conversions) */
  timeLimit?: number;
  /** a drop-kicked conversion (sevens) */
  drop?: boolean;
}

export type PenaltyChoice = 'goal' | 'touch' | 'tap' | 'scrum';

export interface HudState {
  /** Update Day: power-ups, ON FIRE, the Chaos modifier */
  fun?: { powers: string[]; fire: boolean; oppFire: boolean; mod: string | null; golden: boolean; rumble: boolean; blitz: boolean } | null;
  userScore: number;
  cpuScore: number;
  clock: string;
  half: 1 | 2;
  attacking: boolean;
  canAct: boolean;
  controlledName: string;
  controlledNum: number;
  stamina: number;
  timeUp: boolean;
  phase: string;
  phaseNum: number;
  ruck: 'attack' | 'defend' | null;
  /** defending ruck choice so far */
  ruckDef: 'none' | 'contest' | 'fan';
  /** ruck ball speed: quick / slow / danger (turnover risk) */
  ruckBall: 'quick' | 'slow' | 'danger' | null;
  canDrop: boolean;
  mph: number;
  /** a defender is close enough for a hand-off */
  nearDef: boolean;
  /** a defender ahead within sidestep range (the STEP button shows) */
  stepUseful?: boolean;
  /** defending: the carrier is within diving range (the DIVE button shows) */
  diveRange?: boolean;
  /** referee: advantage being played (to the user or the CPU) */
  advantage: null | 'user' | 'cpu';
  /** sin-binned players with time left (mm:ss) */
  sinBin: { team: string; name: string; left: string }[];
  /** red-carded players (off for good) */
  sentOff?: { team: string; name: string }[];
  /** a play to call (lineout win, kick-off …) */
  call: null | { title: string; opts: { id: string; label: string; sub?: string }[]; left: number };
  /** a high ball is dropping onto your player: tap CATCH */
  catchPrompt: boolean;
  /** wind as seen on screen: angle (deg, 0 = up the screen) and mph (same unit as player speed) */
  wind: { deg: number; mph: number };
  /** the carrier is the scrum-half (box kick available) */
  isNine: boolean;
  /** CPU conversion: wait for the run-up, then CHARGE */
  chargePrompt: null | 'wait' | 'go';
  /** close enough to dive for the line */
  canDiveTry: boolean;
  /** your scrum-half has the ball at the base of a ruck */
  atBase: boolean;
  /** ruck ball is ready but your 9 is still getting there */
  nineWait: boolean;
  /** your kick-off / drop-out: drag to aim */
  kickoffAim: boolean;
  /** CPU driving a maul at you: collapse it (penalty risk) or counter-drive */
  maulDefend: boolean;
  /** lining up a penalty kick to touch: show the kick aim */
  penTouch: boolean;
  /** offload window open: PASS now to offload in the tackle */
  offload: boolean;
  /** live scrum push battle: bal -1 (CPU driving) .. +1 (user driving) */
  scrum: null | { bal: number; t: number; dur: number; choose: boolean; userFeed: boolean };
}

export interface EngineResult {
  userScore: number;
  cpuScore: number;
  userTries: number;
  cpuTries: number;
  user: { tries: number; tackles: number; conversions: number; passes: number; penalties: number; dropGoals: number };
  match?: MatchStats;
  /** challenge completed (undefined outside challenges) */
  challenge?: boolean;
  /** the user's players: card / player id, shirt, tries and tackles */
  players?: { id: string; num: number; tries: number; tackles: number }[];
  /** Update Day: MEGA HITs and power-ups (yours), the Chaos modifier */
  fun?: { megaHits: number; powerups: number; mod: string | null };
}

/** Team stats, index 0 = user, 1 = CPU. */
export interface MatchStats {
  possession: [number, number];
  territory: [number, number];
  tackles: [number, number];
  missed: [number, number];
  metres: [number, number];
  lineBreaks: [number, number];
  turnovers: [number, number];
  penalties: [number, number];
  potm: { name: string; team: string; line: string } | null;
}

export type CommentaryTone = 'big' | 'good' | 'bad' | 'info';

/** Referee arm signals shown with the call. */
export type RefSignal = 'penalty' | 'freekick' | 'advantage' | 'try' | 'knockon' | 'forward' | 'scrum' | 'yellow' | 'red' | 'useit' | 'tmo' | 'release';

/** What the score clock flips out to show. */
export type BugKind = 'try' | 'conv' | 'convMiss' | 'pen' | 'penMiss' | 'drop' | 'yellow' | 'red' | 'tmo' | 'bonus' | 'penTry';

export type EngineEvent =
  | { type: 'hud'; hud: HudState }
  | { type: 'commentary'; text: string; tone: CommentaryTone; sub?: string }
  /** the referee's call and arm signal (Gameplay 2.0) */
  | { type: 'ref'; text: string; signal: RefSignal }
  | { type: 'sub'; side: 0 | 1; on: string; off: string; num: number; why: 'tired' | 'injury' | 'tactical' }
  | { type: 'injury'; name: string; team: string }
  /** a stats flash at a stoppage: a = your side, b = theirs */
  | { type: 'statFlash'; label: string; a: number; b: number; pct: boolean }
  /** broadcast score-clock flip: TRY, CONVERSION, PENALTY GOAL... (Gameplay 2.0) */
  | { type: 'bug'; kind: BugKind; side: 0 | 1; team: string; name?: string }
  /** a player's shout: x, y = 0..1 screen position over his head */
  | { type: 'shout'; text: string; x: number; y: number; mine: boolean }
  | { type: 'minigame'; req: MiniGameRequest }
  | { type: 'minigameCancel' }
  | { type: 'placekick'; req: PlaceKickRequest }
  | { type: 'placekickDone' }
  | { type: 'teeRunner'; on: boolean; name: string }
  | { type: 'penalty'; canKick: boolean; resolve: (c: PenaltyChoice) => void }
  | { type: 'halftime' }
  | { type: 'end'; result: EngineResult }
  | { type: 'try'; scorer: string; team: string; userScored: boolean }
  | { type: 'replay'; active: boolean }
  | { type: 'drill'; text: string; progress: string }
  | { type: 'pop'; text: string; tone: 'good' | 'bad' | 'big' }
  | { type: 'shake'; power: number }
  | { type: 'tmo'; stage: 'check' | 'try' | 'notry' | 'review' | 'done'; what?: string }
  | { type: 'intro'; on: boolean; title: string; sub: string }
  | { type: 'drillDone'; score: number; total: number }
  | { type: 'tutorial'; step: number; task: number; stepDone: boolean; finished: boolean };

export type InputAction =
  | { type: 'pass'; long: boolean; dir: -1 | 0 | 1; mode?: PassMode }
  /** finger down on PASS: the carrier starts gathering, the receiver is picked (same frame) */
  | { type: 'passPrime'; dir: -1 | 0 | 1 }
  /** a second tap while the ball is still in the hands turns it into a skip pass */
  | { type: 'passUpgrade'; mode: 'skip' | 'long' }
  | { type: 'kick'; kind: KickKind; dist: number; angle: number; power?: number; tx?: number; tz?: number }
  | { type: 'catch' }
  | { type: 'dropgoal' }
  | { type: 'sidestep' }
  | { type: 'handoff' }
  | { type: 'tackle' }
  | { type: 'dive' }
  | { type: 'switch' }
  | { type: 'addPlayer' }
  | { type: 'scrumPush' }
  | { type: 'ruckContest' }
  | { type: 'ruckFan' }
  | { type: 'scrumPlay'; play: 'left' | 'right' | 'pick' | 'nine' }
  | { type: 'call'; id: string }
  | { type: 'basePass'; dir: -1 | 1 }
  | { type: 'pickGo' }
  | { type: 'charge' }
  | { type: 'collapseMaul' }
  | { type: 'diveTry' }
  | { type: 'snipe' }
  | { type: 'dodge'; dir: -1 | 1 }
  | { type: 'setplay'; id: SetPlayId };

/** auto = the best runner that way; skip = miss out the first man; pop = short flat ball to the nearest support. */
export type PassMode = 'auto' | 'skip' | 'pop';

/** Open-play kicks: punt (long), box (9 only), grubber, chip, high (up-and-under), touch, cross (cross-field). */
export type KickKind = 'punt' | 'grubber' | 'box' | 'chip' | 'high' | 'touch' | 'cross';

export type SetPlayId = 'crash' | 'loop' | 'miss' | 'switch' | 'upandunder' | `custom:${string}`;

export interface InputState {
  moveX: number;
  moveY: number;
  sprint: boolean;
  /** SPRINT button held */
  sprintHold: boolean;
  /** TACKLE held: chase the carrier and tackle when in range */
  tackleHold: boolean;
  /** live kick aim while the kick button is held */
  /** live aim while KICK / GRUB is held: distance in metres, angle in degrees (+ = screen right) */
  kickAim: { active: boolean; kind: KickKind; dist: number; angle: number };
  actions: InputAction[];
}

export const createInput = (): InputState => ({
  moveX: 0,
  moveY: 0,
  sprint: false,
  sprintHold: false,
  tackleHold: false,
  kickAim: { active: false, kind: 'punt', dist: 32, angle: 0 },
  actions: [],
});
