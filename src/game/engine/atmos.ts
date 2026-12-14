/**
 * Atmosphere (Gameplay 2.0): how loud the crowd is, boos for the home side being penalised, and
 * the players' shouts ("Hold!", "Ball's out!", "Left! Left!") shown as little speech bubbles.
 */
import * as THREE from 'three';
import type { MatchEngine } from '../engine';
import { audio } from '../../util/audio';
import { CFG } from '../gameConfig';
import { clamp, rand } from '../../util/rng';
import { dirOf } from './shared';
import type { P, Side } from './shared';

/** 0..1 crowd intensity for this frame. */
export function crowdLevel(eng: MatchEngine): number {
  if (eng.paused) return 0.05;
  if (eng.phase === 'placekick') return CFG.atmos.placeKickHush;
  const live = eng.phase === 'play' || eng.phase === 'ruck' || eng.phase === 'maul';
  if (!live) return 0.2;
  const b = eng.ball;
  const side = b.carrier ? b.carrier.side : b.lastSide;
  // metres from the line the attacking side is heading for
  const toLine = 50 - b.x * dirOf(side);
  const near = clamp((32 - toLine) / 30, 0, 1);
  const home: Side = eng.cfg.userIsHome ? 0 : 1;
  const homeBoost = side === home ? CFG.atmos.homeAttack * near : 0;
  return clamp(0.15 + near * 0.75 + homeBoost + eng.exciteBoost * 0.3, 0, 1);
}

/** The home side penalised: the crowd boos (the away side: a cheer). */
export function penaltyReaction(eng: MatchEngine, offender: Side) {
  const home: Side = eng.cfg.userIsHome ? 0 : 1;
  if (offender === home) audio.boo();
  else audio.cheer(0.45);
}

let lastShout = -9;
const v = new THREE.Vector3();
/** A player shouts: a speech bubble over his head (screen position worked out here). */
export function shout(eng: MatchEngine, p: P | null | undefined, text: string, chance = 1) {
  if (!p || eng.simBot || eng.replay || !rand.chance(chance)) return;
  if (eng.time - lastShout < CFG.atmos.shoutGap) return;
  lastShout = eng.time;
  v.set(p.x, 2.25, p.z).project(eng.camera);
  if (v.z > 1 || Math.abs(v.x) > 0.95 || v.y > 0.9 || v.y < -0.6) return;
  eng.emit({ type: 'shout', text, x: (v.x + 1) / 2, y: (1 - v.y) / 2, mine: p.side === 0 });
}

let callT = 0;
/** Support runners calling for it when your carrier has a man in space. */
export function tickShouts(eng: MatchEngine, dt: number) {
  callT -= dt;
  const c = eng.ball.carrier;
  if (callT > 0 || !c || c.side !== 0 || eng.phase !== 'play' || eng.simBot) return;
  callT = 2.2;
  const sup = eng.teams[0].find((p) => p !== c && p.state === 'free' && Math.hypot(p.x - c.x, p.z - c.z) < 10 && (p.x - c.x) * dirOf(0) < 1 && !eng.nearestOpponent(p, 5));
  if (!sup) return;
  // left or right as you see it on screen
  v.set(sup.x, 0, sup.z).project(eng.camera);
  const sx = v.x;
  v.set(c.x, 0, c.z).project(eng.camera);
  const word = sx < v.x ? 'Left! Left!' : 'Right! Right!';
  shout(eng, sup, rand.chance(0.25) ? 'On your shoulder!' : word, 0.55);
}
