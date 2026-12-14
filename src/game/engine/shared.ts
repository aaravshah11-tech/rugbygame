/** Types, constants and small helpers shared by the engine modules. */
import * as THREE from 'three';
import type { Player, Ratings } from '../../data/players';
import { clamp, rand } from '../../util/rng';
import { CFG } from '../gameConfig';
import type { KickKind } from '../types';
import type { AnimName } from '../view/assets';
import type { Visual } from '../view/visual';
export type Side = 0 | 1;
export type PState = 'free' | 'down' | 'bound' | 'off';
export type Phase = 'pre' | 'kickoff' | 'play' | 'ruck' | 'maul' | 'scrum' | 'lineout' | 'placekick' | 'dead' | 'halftime' | 'fulltime';

import type { PassKind } from '../passMotion';

export interface P {
  side: Side;
  /** game time the ball last reached him (smother tackles land on a fresh catch) */
  gotBallT?: number;
  /** knocked in contact, waiting to come off */
  injured?: boolean;
  /** length of the sidestep in progress (plant, then burst) */
  stepT0?: number;
  num: number;
  data: Player;
  r: Ratings;
  name: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  tx: number;
  tz: number;
  /** smoothed movement goal */
  gx: number;
  gz: number;
  urgency: number;
  state: PState;
  timer: number;
  tackleCD: number;
  catchCD: number;
  sidestepT: number;
  /** sidestep cooldown */
  sidestepCD: number;
  sideDir: number;
  /** gap to the nearest defender when the sidestep started (steps need space) */
  stepGap?: number;
  /** held-up check already made for this carry */
  heldTried?: boolean;
  handoffT: number;
  diveT: number;
  kickT: number;
  /** keeps running through a pass: the passer doesn't check his stride while the ball leaves */
  passRunT?: number;
  stamina: number;
  slotSide: number;
  slotK: number;
  av: Visual;
  /** one-shot animation requested by the game logic this frame */
  fx: AnimName | null;
  /** start the requested one-shot this many seconds in (tackles: so contact lands on the hit) */
  fxFrom?: number;
  celebrateT: number;
  wasDown: boolean;
  /** rendered facing, eased towards `heading` so players turn smoothly */
  face: number;
  casting?: boolean;
  /** lifted off the ground (lineout jumper), metres */
  lift?: number;
  /** Update Day: flying after a MEGA HIT, flips, spins, slides, speed bursts */
  flyVy?: number;
  spin?: number;
  spinAng?: number;
  flipT?: number;
  spinT?: number;
  slideT?: number;
  burstUntil?: number;
  prevFace?: number;
  leanZ?: number;
  leanX?: number;
  /** current locomotion animation, kept with hysteresis so it doesn't flicker */
  loco: 'idle' | 'walk' | 'jog' | 'run';
  /** core actions: how the ball is carried (0 none, 1 right arm, 2 left arm, 3 two hands) */
  carry?: number;
  /** the lying pose to hold after the current fall, and the get-up that matches it */
  lie?: AnimName;
  /** hands already reaching for an incoming pass / kick */
  reach?: boolean;
  /** render-only offset (metres) that eases out: lines bodies up at contact without a pop */
  visDx?: number;
  visDz?: number;
  /** first defender over the ball at a ruck */
  jackal?: boolean;
  /** tackles: committed to a hit, steering the shoulder onto the carrier's waist until contact */
  commit?: { c: P; left: number; dive: boolean; mod: number; tk: AnimName };
  /** tackles: locked to another body while the two go down together (offset from it, metres) */
  bind?: { o: P; ox: number; oz: number; t: number; T: number };
  /** tackles: arms wrapped round this player's thighs (render only), seconds held */
  wrap?: { o: P; t: number; T: number };
  /** rolling away from the breakdown before getting up: 0..1, direction (+1 / -1 across the body) */
  roll?: { t: number; T: number; dir: number; x0: number; z0: number; nx: number; nz: number };
  /** jackal hands-on-ball blend (render) */
  jackalW?: number;
  /** getting up: no running off until the body is upright (seconds left) */
  getupT?: number;
  /** under a high kick, arm up calling for it */
  calling?: boolean;
  /** lineout lifter: 0..1 how far into the lift */
  lifting?: number;
}

export interface PassFlight {
  /** engine time the pass was thrown (double-tap window) */
  startT?: number;
  fx: number;
  fz: number;
  tx: number;
  tz: number;
  t: number;
  T: number;
  peak: number;
  target: P;
  passer: P;
  long: boolean;
  forward: boolean;
  /** a CPU defender reading it: he takes the intercept */
  pick?: P;
  /** pop / spin / long (see passMotion.ts) */
  kind: PassKind;
  /** time left in the passer's hands before the release frame (the flight clock starts after it) */
  hold: number;
  /** heights at release and at the catch */
  fy: number;
  ty: number;
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  state: 'held' | 'pass' | 'air' | 'ground' | 'dead';
  carrier: P | null;
  pass: PassFlight | null;
  lastSide: Side;
  kicker: P | null;
  kickFromX: number;
  bounced: boolean;
  goalCheck: null | { side: Side; kind: 'drop' | 'conversion' | 'penalty' | 'drill' };
  /** kicked to touch from a penalty: the kicking team throws in wherever it goes out */
  penTouch?: boolean;
  wind: boolean;
  grubber: boolean;
  hopT: number;
  /** how the ball turns in flight: spiral (passes, punts) or end over end (place, drop, grubber, chip) */
  spin?: 'spiral' | 'tumble';
}

export const G = 9.81;
export const dirOf = (s: Side) => (s === 0 ? 1 : -1);
export const other = (s: Side): Side => (s === 0 ? 1 : 0);
export const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export const LINES: Record<string, string[]> = {
  try: ['TRY!', 'TRY! What a finish!', 'TRY! Over the line!', 'TRY! Brilliant score!'],
  bigHit: ['Huge hit!', 'Massive tackle!', 'Bone-rattler!', 'What a hit!'],
  knockOn: ['Knock-on', 'Knocked on!', 'Spilled forward'],
  forward: ['Forward pass!', 'That went forward'],
  turnover: ['Turnover!', 'Ball stolen!', 'Jackal! Turnover!'],
  lineBreak: ['Line break!', 'Through the gap!', "He's away!"],
  brokenTackle: ['Broken tackle!', 'Bounced off him!', 'Stepped him!'],
  intercept: ['Intercepted!', 'Picked off!'],
};
export const lastLine: Record<string, string> = {};
/** A random line for the moment, never the same one twice in a row. */
export const line = (k: string) => {
  const opts = LINES[k].filter((l) => l !== lastLine[k]);
  const l = rand.pick(opts.length ? opts : LINES[k]);
  lastLine[k] = l;
  return l;
};


export const REPLAY_SPEED = CFG.replaySpeed;
/** Longest landing distance for each kick type (metres). */
export const KICK_MAX: Record<KickKind, number> = CFG.kickMax;
/** Acceleration and agility from ratings: wingers are sharp, props are slow to get going. */
export function moveStats(p: P): { acc: number; agi: number } {
  const r = p.r;
  const acc = clamp(0.8 + (r.pace - 60) / 120 - (r.strength - 70) / 260, 0.7, 1.25);
  const agi = clamp((r.pace * 0.6 + r.handling * 0.4 - 55) / 40, 0, 1);
  return { acc, agi };
}
/** Orthonormal basis of the key light (it always shines along (35, -70, -45)). */
export type KickType = 'punt' | 'grubber' | 'box' | 'drop' | 'chip' | 'high' | 'touch' | 'cross';
export const GRUB_VY = CFG.grubber.vy;
export const GRUB_REST = CFG.grubber.restitution;
export const GRUB_KEEP = CFG.grubber.keep;
export const GRUB_FRICTION = CFG.grubber.friction;

/** Distance a grubber travels before stopping (no random hops), for the aiming solver. */
export function simulateGrubber(vh: number): number {
  let x = 0;
  let y = 0.7;
  let vx = vh;
  let vy = GRUB_VY;
  let air = true;
  const dt = 1 / 60;
  for (let i = 0; i < 1200; i++) {
    if (air) {
      vy -= G * dt;
      x += vx * dt;
      y += vy * dt;
      if (y <= 0.12) {
        y = 0.12;
        if (Math.abs(vy) > 1.2) {
          vy = -vy * GRUB_REST;
          vx *= GRUB_KEEP;
        } else air = false;
      }
    } else {
      vx *= Math.max(0, 1 - dt * GRUB_FRICTION);
      x += vx * dt;
      if (vx < 0.3) break;
    }
  }
  return x;
}
// append only: replays and online frames store indices into this list
export const ANIMS: AnimName[] = ['idle', 'walk', 'run', 'sidestepL', 'sidestepR', 'pass', 'catch', 'kick', 'tackle', 'dive', 'fall', 'getup', 'celebrate', 'bind', 'lying', 'carry', 'base',
  'carryR', 'carryL', 'carry2', 'passR', 'passL', 'longR', 'longL', 'catchChest', 'catchHigh', 'catchLow', 'callBall', 'punt', 'grubber', 'chip', 'placeKick', 'tackleSide', 'tackleFront', 'tackleBehind', 'ankleTap', 'smother', 'hitBack', 'hitFwd', 'hitSideR', 'stumble', 'lieFront', 'lieBack', 'lieFrontPlace', 'lieBackPlace', 'lieWrap', 'getupFront', 'getupBack', 'scrumCrouch', 'scrumBind', 'scrumPush', 'ruckBind', 'jackal', 'clearout', 'maulBind', 'maulCarry', 'basePassR', 'lineoutJump', 'lift', 'liftDip', 'lineoutThrow', 'hitSideL', 'basePassL', 'handoff', 'jog', 'defend', 'popR', 'popL'];

export interface ReplayFrame {
  p: Float32Array; // per player: x, z, heading, base anim, time scale, triggered anim
  bx: number;
  by: number;
  bz: number;
  flying: boolean;
}

/** Selector colour: the team's primary, unless it's too dark to see against the night sky. */
export function indicatorColor(kit: { primary: string; secondary: string }) {
  const c = new THREE.Color(kit.primary);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (l > 0.12) return kit.primary;
  const s = new THREE.Color(kit.secondary);
  return 0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b > 0.12 ? kit.secondary : '#eb8f48';
}

export function hashCode(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

/**
 * Sevens: the shirts (team index) that stay on the pitch. Hooker, lock and number 8 are the three
 * forwards (the engine's lineout throw, jumper and scrum pick-up use them); 9, 10, 13 and 14 are
 * the backs. Everyone else sits out the match.
 */
export const SEVENS_ACTIVE = [1, 3, 7, 8, 9, 12, 13];

/** Named goal kickers: they take every kick for their side while on the pitch (BGS: SE Davis, the 10). */
export const DESIGNATED_KICKERS = ['SE Davis'];
/** The side's kicker: a designated kicker if one is on, otherwise the best boot on the pitch. */
export function goalKicker(team: P[]): P {
  const on = team.filter((p) => p.state !== 'off');
  const named = on.find((p) => DESIGNATED_KICKERS.includes(`${p.data.first} ${p.data.last}`));
  return named ?? [...(on.length ? on : team)].sort((a, b) => b.r.kicking - a.r.kicking)[0];
}
