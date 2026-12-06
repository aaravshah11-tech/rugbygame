/**
 * Conversions taken by SE Davis: Sam Griffiths runs on from the touchline with the kicking tee,
 * hands it over and jogs off again. His name shows while he is on, and it can be skipped.
 */
import * as THREE from 'three';
import type { MatchEngine } from '../engine';
import { Avatar, makeTeamKit } from '../view/avatar';
import { FIELD } from '../field';
import { dist } from './shared';
import type { P } from './shared';

export const TEE_RUNNER = { name: 'Sam Griffiths', kicker: 'SE Davis', speed: 6.4, handOver: 0.7, offSpeed: 4.2 };

export type TeeRun = {
  stage: 'in' | 'hand' | 'off';
  t: number;
  x: number;
  z: number;
  /** touchline he came from (and goes back to) */
  homeZ: number;
  onDone: (() => void) | null;
  av: Avatar | null;
  tee: THREE.Mesh | null;
};

export function isTeeKicker(p: P | null | undefined): boolean {
  return !!p && `${p.data.first} ${p.data.last}` === TEE_RUNNER.kicker;
}

/** Starts the run-on; `then` runs once the tee has been handed over (or the run is skipped). */
export function startTeeRun(eng: MatchEngine, kicker: P, then: () => void) {
  endTeeRun(eng);
  const homeZ = (kicker.z >= 0 ? 1 : -1) * (FIELD.halfW + 3);
  const run: TeeRun = { stage: 'in', t: 0, x: kicker.x - 4 * Math.sign(kicker.x || 1), z: homeZ, homeZ, onDone: then, av: null, tee: null };
  const asset = eng.asset;
  const team = kicker.side === 0 ? eng.cfg.user : eng.cfg.cpu;
  if (asset) {
    const av = new Avatar(asset, makeTeamKit(team.kit), { num: 23, forward: false, skin: 2, hair: 1, scrumCap: false });
    av.root.rotation.order = 'YXZ';
    eng.scene.add(av.root);
    run.av = av;
    // the kicking tee: a small orange cone carried in the hand
    const tee = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0xeb8f48, roughness: 0.6 }));
    eng.scene.add(tee);
    run.tee = tee;
  }
  eng.teeRun = run;
  eng.emit({ type: 'teeRunner', on: true, name: TEE_RUNNER.name });
}

/** Tap SKIP: the tee is already there and the kick is on. */
export function skipTeeRun(eng: MatchEngine) {
  const r = eng.teeRun;
  if (!r) return;
  const done = r.onDone;
  r.onDone = null;
  endTeeRun(eng);
  done?.();
}

export function endTeeRun(eng: MatchEngine) {
  const r = eng.teeRun;
  if (!r) return;
  if (r.av) eng.scene.remove(r.av.root);
  if (r.tee) {
    eng.scene.remove(r.tee);
    r.tee.geometry.dispose();
    (r.tee.material as THREE.Material).dispose();
  }
  eng.teeRun = null;
  eng.emit({ type: 'teeRunner', on: false, name: TEE_RUNNER.name });
}

const hand = new THREE.Vector3();

export function tickTeeRun(eng: MatchEngine, dt: number) {
  const r = eng.teeRun;
  if (!r) return;
  const k = eng.placeKicker;
  if (eng.phase !== 'placekick' && r.stage !== 'off') {
    endTeeRun(eng);
    return;
  }
  r.t += dt;
  let tx = r.x;
  let tz = r.z;
  let speed = 0;
  if (r.stage === 'in' && k) {
    // stop beside the kicker, on the touchline side
    tx = k.x;
    tz = k.z + Math.sign(r.homeZ) * 0.9;
    speed = TEE_RUNNER.speed;
    if (dist(r.x, r.z, tx, tz) < 0.35) {
      r.stage = 'hand';
      r.t = 0;
      r.av?.trigger('passR', 1);
    }
  } else if (r.stage === 'hand') {
    if (r.t > TEE_RUNNER.handOver) {
      r.stage = 'off';
      r.t = 0;
      const done = r.onDone;
      r.onDone = null;
      if (r.tee) r.tee.visible = false; // the tee is on the ground under the ball now
      done?.();
    }
  } else {
    tx = r.x;
    tz = r.homeZ;
    speed = TEE_RUNNER.offSpeed;
    if (Math.abs(r.z - r.homeZ) < 0.5) {
      endTeeRun(eng);
      return;
    }
  }
  const dx = tx - r.x;
  const dz = tz - r.z;
  const d = Math.hypot(dx, dz);
  if (speed > 0 && d > 0.01) {
    const step = Math.min(d, speed * dt);
    r.x += (dx / d) * step;
    r.z += (dz / d) * step;
  }
  if (r.av) {
    const heading = r.stage === 'hand' && k ? Math.atan2(k.z - r.z, k.x - r.x) : Math.atan2(dz, dx);
    r.av.root.position.set(r.x, 0, r.z);
    r.av.root.rotation.y = -heading;
    r.av.setBase(speed > 5 ? 'run' : speed > 0 ? 'walk' : 'idle', 1);
    r.av.update(dt);
    if (r.tee && r.tee.visible) {
      r.av.handPosition(hand);
      r.tee.position.copy(hand);
    }
  }
}
