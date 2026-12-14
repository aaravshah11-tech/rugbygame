/** Drawing the match: animation choice, render sync, replays, aim arcs, rain, call icons and the camera. */
import type { MatchEngine } from '../engine';
import * as THREE from 'three';
import { clamp } from '../../util/rng';
import { FIELD } from '../field';
import type { AnimName } from '../view/assets';
import { ANIMS, G, GRUB_FRICTION, GRUB_KEEP, GRUB_REST, REPLAY_SPEED, dirOf, dist } from './shared';
import { RELEASE_AT } from '../view/poses';
import { PASS_FLIGHT, PASS_TIMING } from '../passMotion';

const passAimV = new THREE.Vector3();
const wrapA = new THREE.Vector3();
const wrapB = new THREE.Vector3();
const rollQ = new THREE.Quaternion();
const rollAxis = new THREE.Vector3();
const capA = new THREE.Vector3();
const capB = new THREE.Vector3();

/** Hands for a tackle wrap (round the carrier's thighs) or a jackal (on the ball); weight, or 0 for none. */
function handsFor(eng: MatchEngine, p: P, dt: number): number {
  const W = p.wrap;
  if (W) {
    W.t += dt;
    if (W.t >= W.T || W.o.state === 'off') {
      p.wrap = undefined;
      return 0;
    }
    if (!W.o.av.thighs?.(wrapA, wrapB)) return 0;
    // round the back of the legs: push both targets through to the far side of the thighs
    const ux = W.o.x - p.x;
    const uz = W.o.z - p.z;
    const n = Math.hypot(ux, uz) || 1;
    wrapA.x += (ux / n) * 0.09;
    wrapA.z += (uz / n) * 0.09;
    wrapB.x += (ux / n) * 0.09;
    wrapB.z += (uz / n) * 0.09;
    // squeeze: hands come together behind the thighs
    const mx = (wrapA.x + wrapB.x) / 2;
    const mz = (wrapA.z + wrapB.z) / 2;
    wrapA.x += (mx - wrapA.x) * 0.35;
    wrapA.z += (mz - wrapA.z) * 0.35;
    wrapB.x += (mx - wrapB.x) * 0.35;
    wrapB.z += (mz - wrapB.z) * 0.35;
    return Math.min(1, W.t / 0.07) * Math.min(1, (W.T - W.t) / 0.22);
  }
  // jackal: crouched over the tackled player, both hands on the ball
  const r = eng.ruck;
  if (p.jackal && p.state === 'bound' && r && eng.ball.state === 'dead' && dist(p.x, p.z, eng.ball.x, eng.ball.z) < 1.4) {
    const b = eng.ballMesh.position;
    const ax = b.x - p.x;
    const az = b.z - p.z;
    const n = Math.hypot(ax, az) || 1;
    wrapA.set(b.x - (az / n) * 0.09, b.y + 0.04, b.z + (ax / n) * 0.09);
    wrapB.set(b.x + (az / n) * 0.09, b.y + 0.04, b.z - (ax / n) * 0.09);
    p.jackalW = Math.min(1, (p.jackalW ?? 0) + dt * 4);
    return p.jackalW;
  }
  p.jackalW = 0;
  return 0;
}

/**
 * Keep the ball out of bodies on the ground: a point inside anyone lying down (a capsule from his
 * feet to his head) is pushed out to the edge.
 */
function clearOfBodies(eng: MatchEngine, pos: THREE.Vector3) {
  for (const q of eng.players) {
    if (q.state !== 'down') continue;
    if (Math.abs(q.x - pos.x) > 2.2 || Math.abs(q.z - pos.z) > 2.2) continue;
    if (!q.av.footPosition) continue;
    q.av.footPosition(capA);
    q.av.headPosition(capB);
    const sx = capB.x - capA.x;
    const sz = capB.z - capA.z;
    const L2 = sx * sx + sz * sz || 1;
    const k = clamp(((pos.x - capA.x) * sx + (pos.z - capA.z) * sz) / L2, 0, 1);
    const cx = capA.x + sx * k;
    const cz = capA.z + sz * k;
    let dx = pos.x - cx;
    let dz = pos.z - cz;
    const d = Math.hypot(dx, dz);
    const R = 0.3;
    if (d >= R) continue;
    if (d < 1e-4) {
      // dead centre: out to the side of the body
      dx = -sz;
      dz = sx;
    }
    const n = Math.hypot(dx, dz) || 1;
    pos.x = cx + (dx / n) * R;
    pos.z = cz + (dz / n) * R;
  }
}
import type { P, ReplayFrame } from './shared';

// ---------------------------------------------------------------- rendering
/** The lying pose each fall ends in (get-ups are chosen to match). */
const LIE_AFTER: Partial<Record<AnimName, AnimName>> = {
  tackleSide: 'lieWrap', tackleFront: 'lieWrap', tackleBehind: 'lieWrap', ankleTap: 'lieFront', dive: 'lieFront', tackle: 'lieWrap',
  hitBack: 'lieBackPlace', hitSideL: 'lieBackPlace', hitSideR: 'lieBackPlace', hitFwd: 'lieFrontPlace', fall: 'lieBack',
};
const FACE_UP = new Set<AnimName>(['lieBack', 'lieBackPlace']);

export function animFor(eng: MatchEngine, p: P, speed: number): [AnimName, number] {
  if (p.state === 'down') return [p.lie ?? 'lieFront', 1];
  if (p.state === 'bound') {
    if (eng.phase === 'scrum') return !eng.scrum ? ['scrumCrouch', 1] : eng.scrum && eng.scrum.stage === 'push' && eng.scrum.t > 0.9 ? ['scrumPush', 0.8 + Math.min(0.7, Math.abs(eng.scrum.bal) * 0.4)] : eng.scrum && eng.scrum.t < 0.45 ? ['scrumCrouch', 1] : ['scrumBind', 1];
    if (eng.maul) return [eng.ball.carrier === p ? 'maulCarry' : 'maulBind', 0.7 + Math.min(1, speed * 0.6)];
    if (p.jackal) return ['jackal', 1];
    return ['ruckBind', 1];
  }
  if (eng.atBaseT >= 0 && eng.ball.carrier === p && eng.phase === 'play') return ['base', 1];
  if (eng.phase === 'scrum' && p.num === 9 && p.state === 'free' && eng.ball.state === 'dead') return ['base', 1];
  if (eng.maul && eng.ball.carrier === p) return ['maulCarry', 0.8 + Math.min(0.8, speed * 0.5)];
  if ((p.lift ?? 0) > 0.15) return ['lineoutJump', 1];
  if (p.lifting) return [p.lifting > 0.5 ? 'lift' : 'liftDip', 1];
  if (p.celebrateT > 0) return ['celebrate', 1];
  // Hysteresis: a player has to clearly speed up or slow down before the clip changes.
  // walk (< ~2 m/s) -> jog -> sprint (> ~5 m/s)
  const l = p.loco;
  if (speed < 0.3) p.loco = 'idle';
  else if (l === 'idle' && speed > 0.7) p.loco = speed > 2.2 ? 'jog' : 'walk';
  else if (l === 'walk' && speed > 2.2) p.loco = 'jog';
  else if (l === 'jog' && speed < 1.7) p.loco = 'walk';
  else if (l === 'jog' && speed > 5.2) p.loco = 'run';
  else if (l === 'run' && speed < 4.4) p.loco = 'jog';
  if (p.loco === 'idle') {
    // defenders in the line sit in a ready stance while the other side has the ball
    const c = eng.ball.carrier;
    if (eng.phase === 'play' && c && c.side !== p.side && p.state === 'free' && Math.abs(p.x - c.x) < 25) return ['defend', 1];
    return ['idle', 1];
  }
  // playback matched to the measured stride so feet don't skate
  const gs = eng.asset?.gaitSpeed ?? {};
  if (p.loco === 'walk') return ['walk', clamp(speed / (gs.walk ?? 1.6), 0.55, 1.9)];
  if (p.loco === 'jog') return ['jog', clamp(speed / (gs.jog ?? 3.6), 0.6, 1.6)];
  return ['run', clamp(speed / (gs.run ?? 6.4), 0.65, 1.6)];
}

/** Ball carrying: two hands when running at a defender, otherwise tucked away from the nearest one. */
function carryFor(eng: MatchEngine, p: P): number {
  const b = eng.ball;
  if (b.carrier !== p || b.state !== 'held' || p.state !== 'free' || (eng.atBaseT >= 0 && eng.phase === 'play') || eng.maul) return 0;
  let best = 1e9;
  let dx = 0;
  let dz = 0;
  for (const o of eng.teams[p.side === 0 ? 1 : 0]) {
    if (o.state === 'off') continue;
    const d2 = (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
    if (d2 < best) [best, dx, dz] = [d2, o.x - p.x, o.z - p.z];
  }
  const d = Math.sqrt(best);
  const fwd = dx * Math.cos(p.face) + dz * Math.sin(p.face);
  // in contact range and in front: both hands, ready to pass or take the hit
  if (d < 6 && fwd > -1) return 3;
  if (p.carry === 3 && d < 7.5 && fwd > -1.5) return 3;
  // player's left is (sin h, -cos h) in pitch space
  const left = dx * Math.sin(p.face) - dz * Math.cos(p.face);
  const cur = p.carry === 1 || p.carry === 2 ? p.carry : left > 0 ? 1 : 2;
  if (d > 16) return cur;
  if (cur === 1 && left < -0.8) return 2;
  if (cur === 2 && left > 0.8) return 1;
  return cur;
}
const CARRY_MODES = [null, 'R', 'L', 'two'] as const;

/** Map the engine's generic action names to the right variant for this moment. */
function variantFor(eng: MatchEngine, p: P, trig: AnimName): AnimName {
  const b = eng.ball;
  if (trig === 'pass') {
    const tg = b.pass?.target;
    if (!tg) return 'passR';
    const left = (tg.x - p.x) * Math.sin(p.face) - (tg.z - p.z) * Math.cos(p.face);
    return b.pass?.long ? (left > 0 ? 'longL' : 'longR') : left > 0 ? 'passL' : 'passR';
  }
  if (trig === 'catch') return b.y > 1.75 ? 'catchHigh' : b.y < 0.75 ? 'catchLow' : 'catchChest';
  if (trig === 'kick') return eng.phase === 'placekick' ? 'placeKick' : b.grubber ? 'grubber' : 'punt';
  if (trig === 'tackle') return 'tackleSide';
  return trig;
}

/** Hands up before the ball arrives: reach for a pass, call for a high kick. */
function reachFor(eng: MatchEngine, p: P): AnimName | null {
  const b = eng.ball;
  if (p.state !== 'free') return null;
  if (b.state === 'pass' && b.pass && b.pass.target === p && !p.reach) {
    const left = b.pass.T - b.pass.t + b.pass.hold;
    // players with the pass rig turn their hands to the ball procedurally (see the render loop)
    if (p.av.hasPassRig) {
      if (left < 0.45) p.reach = true;
      return null;
    }
    if (left < 0.24) {
      p.reach = true;
      // height the ball will arrive at: long passes drop in higher
      return b.pass.long && b.pass.peak > 0.7 ? 'catchHigh' : 'catchChest';
    }
  }
  return null;
}

export function render(eng: MatchEngine, dt: number) {
  const b = eng.ball;
  const m4 = new THREE.Matrix4();
  const rf = eng.netGuest ? eng.netGuest() : eng.replay ? eng.replayFrame() : null;
  const record = !rf && dt > 0 && (eng.recordAcc += dt) >= 1 / 30;
  // live host: capture every frame for the guest (replays included)
  const capture = eng.remote && !rf ? { p: new Float32Array(eng.players.length * 6), bx: b.x, by: b.y, bz: b.z, flying: b.state === 'air' || b.state === 'pass' } : null;
  if (eng.remote) eng.netOut = rf ?? capture;
  const rec: ReplayFrame | null = record ? { p: new Float32Array(eng.players.length * 6), bx: b.x, by: b.y, bz: b.z, flying: b.state === 'air' || b.state === 'pass' } : null;
  if (record) eng.recordAcc = 0;
  const animDt = rf ? dt * REPLAY_SPEED : dt;
  // far-away detail: on-screen pixels per metre at 1 m from the camera
  const lodK = eng.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(eng.camera.fov) / 2));
  // lineout: lifters stay under the jumper while he's up, then let him down
  const lh = eng.loHold;
  if (lh && !rf) {
    const up = (lh.jumper.lift ?? 0) > 0.15 && lh.jumper.state === 'free';
    lh.lifters.forEach((l, i) => {
      if (up && l.state === 'free') {
        l.lifting = 1;
        l.x = lh.jumper.x;
        l.z = lh.jumper.z + (i ? 0.55 : -0.55);
        l.vx = l.vz = 0;
      } else l.lifting = 0;
    });
    if (!up) eng.loHold = null;
  }
  // under a high kick: who is getting under it, and how long until it comes down
  let catcher: P | null = null;
  let tLand = 0;
  if (!rf && b.state === 'air' && !b.grubber && !b.goalCheck && b.y > 2.2) {
    const disc = b.vy * b.vy + 2 * G * (b.y - 1.6);
    tLand = disc > 0 ? (b.vy + Math.sqrt(disc)) / G : 0;
    const lx = b.x + b.vx * tLand;
    const lz = b.z + b.vz * tLand;
    let best = 16;
    for (const q of eng.players) {
      if (q.state !== 'free' || q === b.kicker) continue;
      const d2 = (q.x - lx) ** 2 + (q.z - lz) ** 2;
      if (d2 < best) [best, catcher] = [d2, q];
    }
  }
  let si = 0;
  eng.players.forEach((p, i) => {
    const off = p.state === 'off';
    p.av.root.visible = !off;
    if (off) {
      m4.makeScale(0, 0, 0);
      eng.shadows.setMatrixAt(si++, m4);
      return;
    }
    let x: number, z: number, heading: number, base: AnimName, ts: number, trig: AnimName | null;
    let fxFrom: number | undefined;
    let carry = 0;
    if (rf) {
      const o = i * 6;
      [x, z, heading] = [rf.p[o], rf.p[o + 1], rf.p[o + 2]];
      base = ANIMS[rf.p[o + 3]];
      // the carry mode rides in the tens of the time scale (keeps replay / online frames the same size)
      carry = Math.floor(rf.p[o + 4] / 10);
      ts = rf.p[o + 4] - carry * 10;
      trig = rf.p[o + 5] >= 0 ? ANIMS[rf.p[o + 5]] ?? null : null;
    } else {
      const speed = Math.hypot(p.vx, p.vz);
      const atBase = eng.atBaseT >= 0 && eng.ball.carrier === p;
      if (atBase || p.state === 'down') {
        // keep facing as set
      } else if (speed > 1.1) p.heading = Math.atan2(p.vz, p.vx);
      else if (p.state === 'bound') {
        // bound in a ruck, maul or scrum: square on to the opposition once there
        if (speed > 1.2 && !eng.scrum && !eng.maul) p.heading = Math.atan2(p.vz, p.vx);
        else p.heading = p.side === 0 ? 0 : Math.PI;
      }
      else if (p.state === 'free' && eng.phase !== 'play' && eng.phase !== 'kickoff') p.heading = p.side === 0 ? 0 : Math.PI;
      else if (p.state === 'free' && eng.ball.carrier !== p) {
        // standing or shuffling: look at the ball rather than flicking with every small step
        const bx = eng.ball.x - p.x;
        const bz = eng.ball.z - p.z;
        if (bx * bx + bz * bz > 1) p.heading = Math.atan2(bz, bx);
      }
      x = p.x;
      z = p.z;
      let dh = p.heading - p.face;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      p.face += dh * Math.min(1, dt * (speed > 3 ? 10 : 6));
      heading = p.face;
      trig = p.fx ? variantFor(eng, p, p.fx) : null;
      p.fx = null;
      if (trig) fxFrom = p.fxFrom;
      p.fxFrom = undefined;
      if (dt > 0) {
        const down = p.state === 'down';
        // went down without a specific action: a ball carrier is knocked back, anyone else goes to ground forwards
        if (trig && LIE_AFTER[trig]) p.lie = LIE_AFTER[trig];
        if (down && !p.wasDown && !trig && !p.av.busy) {
          trig = 'dive';
          p.lie = 'lieFront';
        }
        if (down && !p.lie) p.lie = 'lieFront';
        if (!down && p.wasDown) {
          if (p.state === 'free' && (!trig || trig === 'getup')) trig = p.lie && FACE_UP.has(p.lie) ? 'getupBack' : 'getupFront';
          p.lie = undefined;
        }
        p.wasDown = down;
        p.celebrateT = Math.max(0, p.celebrateT - dt);
        if (!trig) trig = reachFor(eng, p);
        // the catcher calls for it (arm up), then goes up for it when it's dropping in high
        const calling = p === catcher && tLand > 0.4;
        if (calling && !p.calling && !trig) trig = 'callBall';
        if (!calling && p.calling) {
          if (p === catcher && tLand > 0 && !trig) {
            trig = 'catchHigh';
            p.reach = true;
          } else p.av.clearUpper?.();
        }
        p.calling = calling;
        if (eng.ball.state !== 'pass' || eng.ball.pass?.target !== p) p.reach = false;
      }
      [base, ts] = eng.animFor(p, speed);
      carry = carryFor(eng, p);
      p.carry = carry;
      // render-only alignment offset (contact): eases away over ~0.25s
      if (p.visDx || p.visDz) {
        x += p.visDx ?? 0;
        z += p.visDz ?? 0;
        const k = Math.exp(-dt * 12);
        p.visDx = Math.abs((p.visDx ?? 0) * k) < 0.01 ? 0 : (p.visDx ?? 0) * k;
        p.visDz = Math.abs((p.visDz ?? 0) * k) < 0.01 ? 0 : (p.visDz ?? 0) * k;
      }
    }
    if (rec || capture) {
      const row = [x, z, heading, ANIMS.indexOf(base), ts + carry * 10, trig ? ANIMS.indexOf(trig) : -1];
      rec?.p.set(row, i * 6);
      capture?.p.set(row, i * 6);
    }
    p.av.root.position.set(x, p.lift ?? 0, z);
    p.av.root.rotation.y = -heading;
    if (!rf) {
      // body lean: forward with speed/acceleration, into the turn when cutting
      const sp = Math.hypot(p.vx, p.vz);
      const fwdLean = p.state === 'free' ? clamp(sp / 8, 0, 1) * 0.1 : 0;
      let turn = heading - (p.prevFace ?? heading);
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      p.prevFace = heading;
      const bank = p.state === 'free' && dt > 0 ? clamp((turn / dt) * sp * 0.012, -0.16, 0.16) : 0;
      p.leanZ = (p.leanZ ?? 0) + (fwdLean - (p.leanZ ?? 0)) * Math.min(1, dt * 6);
      p.leanX = (p.leanX ?? 0) + (bank - (p.leanX ?? 0)) * Math.min(1, dt * 6);
      p.av.root.rotation.z = -p.leanZ;
      p.av.root.rotation.x = p.leanX;
      // Update Day: backflips, airborne spins after a MEGA HIT, spin moves
      if (p.flipT) {
        p.av.root.rotation.x = (1 - p.flipT) * Math.PI * 2;
        p.av.root.position.y = Math.sin((1 - p.flipT) * Math.PI) * 1.4;
      }
      if (p.flyVy !== undefined) {
        p.spinAng = (p.spinAng ?? 0) + (p.spin ?? 0) * dt;
        p.av.root.rotation.z = p.spinAng;
      } else p.spinAng = 0;
      if (p.spinT) p.av.root.rotation.y = -heading - (1 - p.spinT / 0.6) * Math.PI * 2;
      // rolling away from the ruck: a log roll along the body, lifted so it rolls over the grass
      if (p.roll && p.state === 'down') {
        const u = Math.min(1, p.roll.t / p.roll.T);
        const ang = p.roll.dir * Math.PI * 2 * (u * u * (3 - 2 * u));
        rollAxis.set(Math.cos(heading), 0, Math.sin(heading));
        p.av.root.quaternion.premultiply(rollQ.setFromAxisAngle(rollAxis, ang));
        p.av.root.position.y += 0.14 * (1 - Math.cos(ang)) + 0.1 * Math.abs(Math.sin(ang));
      }
    }
    p.av.setBase(base, ts);
    p.av.setCarry?.(CARRY_MODES[carry] ?? null);
    if (trig) {
      // impacts cut in fast; throws and kicks start just before the release so the ball leaves on the right frame
      const hit = trig.startsWith('hit') || trig.startsWith('tackle') || trig === 'ankleTap' || trig === 'dive' || trig === 'stumble';
      const rel = RELEASE_AT[trig];
      const from = fxFrom !== undefined ? fxFrom : rel !== undefined && trig !== 'placeKick' ? Math.max(0, rel - 0.09) : 0;
      const tsc = trig === 'getup' ? 1.8 : trig === 'fall' ? 1.3 : trig === 'getupFront' || trig === 'getupBack' ? 2 : 1;
      p.av.trigger(trig, tsc, { fade: hit ? 0.07 : trig.startsWith('getup') ? 0.22 : undefined, from });
    }
    if (!rf) {
      // pass rig: the passer turns to where it's going, locked to the engine's release frame;
      // the receiver turns his hands to the incoming ball and takes it in stride
      const f = b.state === 'pass' ? b.pass : null;
      if (f && f.passer === p && p.av.setPassAim) {
        p.av.setPassAim(passAimV.set(f.tx, f.ty, f.tz));
        if (f.hold > 0) p.av.syncPass?.(PASS_TIMING[f.kind].release - f.hold);
      }
      if (p.av.setReach) {
        const eta = f && f.target === p && f.hold <= 0 && p.state === 'free' ? f.T - f.t : Infinity;
        p.av.setReach(eta < 0.9 ? passAimV.set(b.x, b.y, b.z) : null, eta);
      }
      // arms round the thighs in a tackle / hands on the ball over a ruck
      if (p.av.setWrap) {
        const w = dt > 0 ? handsFor(eng, p, dt) : 0;
        p.av.setWrap(w > 0 ? wrapA : null, wrapB, w);
      }
    }
    p.av.updateDetail?.(eng.camera, lodK);
    p.av.update(animDt);
    m4.makeTranslation(x, 0.02, z);
    eng.shadows.setMatrixAt(si++, m4);
  });
  if (rec) {
    eng.history.push(rec);
    if (eng.history.length > 300) eng.history.shift(); // 10 seconds at 30fps (replays + try clips)
  }

  // ball: sits in the carrier's hands, otherwise follows physics
  const ballPos = eng.tmpV;
  const passHold = !rf && b.state === 'pass' && !!b.pass && b.pass.hold > 0;
  if (rf) ballPos.set(rf.bx, rf.by, rf.bz);
  else if (b.state === 'held' && b.carrier && eng.atBaseT >= 0 && eng.phase === 'play') {
    const c = b.carrier;
    ballPos.set(c.x + Math.cos(c.face) * 0.62, 0.14, c.z + Math.sin(c.face) * 0.62);
  } else if (!rf && eng.spill && b.state === 'dead' && eng.spill.t < 1.3) {
    const s = eng.spill;
    s.t += dt;
    const u = Math.min(1, s.t / 1.3);
    const ease = 1 - (1 - u) * (1 - u);
    ballPos.set(s.x + s.d * 2.6 * ease, 0.13 + Math.abs(Math.sin(s.t * 8)) * 0.7 * (1 - u) ** 2 + (1 - Math.min(1, s.t * 6)) * 0.9, s.z + s.side * ease);
  } else if (eng.phase === 'ruck' && b.state === 'dead' && eng.ruck?.tackled?.state === 'down') {
    // placed back: under the tackled player's hand, on the grass
    eng.ruck.tackled.av.handPosition(ballPos);
    ballPos.y = 0.13;
    // only if he's put it back on his own side (towards his team); otherwise where it was placed
    const d = dirOf(eng.ruck.att);
    if (dist(ballPos.x, ballPos.z, b.x, b.z) > 1.6 || (ballPos.x - eng.ruck.tackled.x) * d > 0.1) ballPos.set(b.x, b.y, b.z);
    clearOfBodies(eng, ballPos);
  } else if (b.state === 'held' && b.carrier && b.carrier.state !== 'down') {
    (b.carrier.av.ballAnchor ? b.carrier.av.ballAnchor(ballPos) : b.carrier.av.handPosition(ballPos));
    ballPos.y = Math.max(0.3, ballPos.y);
  } else if (passHold) {
    // pass wound up but not yet released: it's still in his hands
    const pp = b.pass!.passer;
    (pp.av.ballAnchor ? pp.av.ballAnchor(ballPos) : pp.av.handPosition(ballPos));
  } else ballPos.set(b.x, b.y, b.z);
  if (eng.spill && (b.state !== 'dead' || eng.spill.t >= 1.3)) eng.spill = null;
  const flying = rf ? rf.flying : (b.state === 'air' || b.state === 'pass' || !!eng.spill) && !passHold;
  const bv = eng.ballVis;
  if (!rf) {
    // release: ease from the hands / boot onto the flight path instead of jumping
    // (a pass leaves from the palms on its release frame: only a touch of easing)
    const relT = b.state === 'pass' ? 0.04 : 0.13;
    if (flying && !bv.flying && bv.held) bv.rel = relT;
    if (bv.rel > 0 && flying) {
      bv.rel = Math.max(0, bv.rel - dt);
      const u = 1 - bv.rel / relT;
      const s = u * u * (3 - 2 * u);
      ballPos.lerpVectors(bv.last, ballPos, s);
    } else bv.rel = 0;
    // catch: the ball is gathered into the hands over a few frames rather than snapping there
    const heldNow = (b.state === 'held' && !!b.carrier) || passHold;
    if (heldNow && !bv.held && bv.flying) bv.grab = 0.1;
    if ((bv.grab ?? 0) > 0 && heldNow) {
      bv.grab = Math.max(0, (bv.grab ?? 0) - dt);
      const u = 1 - (bv.grab ?? 0) / 0.1;
      ballPos.lerpVectors(bv.last, ballPos, u * u * (3 - 2 * u));
    } else bv.grab = 0;
    bv.held = heldNow;
  }
  bv.flying = flying;
  eng.ballMesh.position.copy(ballPos);
  if (flying && dt > 0) {
    // long axis along the flight; spiral spins about it, a kicked "end over end" ball tumbles across it
    const vel = bv.vel.subVectors(ballPos, bv.last);
    if (vel.lengthSq() > 1e-6) {
      vel.normalize();
      bv.q.setFromUnitVectors(bv.axis, vel);
      const spiral = (rf ? true : b.spin !== 'tumble');
      // passes: a pop barely turns, a spin pass rotates, a long one spirals hard
      bv.spin += dt * (spiral ? (b.state === 'pass' ? (b.pass ? PASS_FLIGHT[b.pass.kind].spin : 14) : 18) : 11);
      bv.r.setFromAxisAngle(spiral ? bv.axis : bv.side, bv.spin);
      eng.ballMesh.quaternion.copy(bv.q).multiply(bv.r);
    }
  } else if (passHold) {
    // across the body in both hands, pointing where it's going
    const pp = b.pass!.passer;
    eng.ballMesh.rotation.set(0, -pp.face + Math.PI / 2, 0.15);
  } else if (b.carrier && b.state === 'held') {
    // tucked: nose up and forward; in two hands: across the body
    const two = b.carrier.carry === 3;
    eng.ballMesh.rotation.set(0, -b.carrier.face + (two ? Math.PI / 2 : 0), two ? 0.15 : 0.55);
  } else if (b.state === 'ground' || b.state === 'dead') {
    // settle on its side
    eng.ballMesh.rotation.x *= 0.9;
    eng.ballMesh.rotation.z *= 0.9;
  }
  bv.last.copy(ballPos);
  m4.makeScale(0.45, 1, 0.45);
  m4.setPosition(ballPos.x, 0.021, ballPos.z);
  eng.shadows.setMatrixAt(si, m4);
  eng.shadows.instanceMatrix.needsUpdate = true;
  eng.ballFx.update(ballPos, flying, eng.camera, eng.time);

  // real shadows only for the players nearest the action
  if (eng.quality.shadows) {
    const fx = eng.camLook.x;
    const fz = eng.camLook.z;
    // Players already casting get a head start, so the set doesn't flip back and forth.
    const score = (p: P) => (p.x - fx) ** 2 + (p.z - fz) ** 2 - (p.casting ? 30 : 0);
    const order = eng.players.filter((p) => p.state !== 'off').sort((a, c) => score(a) - score(c));
    order.forEach((p, i) => {
      const on = i < eng.quality.shadowCasters;
      if (on !== p.casting) p.av.setShadow((p.casting = on));
    });
    // Move the shadow map in whole texels so shadow edges don't shimmer as the camera pans.
    const key = eng.stadium.key;
    const sc = key.shadow.camera as THREE.OrthographicCamera;
    const texel = (sc.right - sc.left) / key.shadow.mapSize.x || 0.05;
    // Snap in the light's own right/up axes (the light direction is fixed for the match).
    const L = eng.shadowBasis ?? (eng.shadowBasis = basisFor(eng.stadium.sunDir));
    const f3 = eng.tmpV2.set(fx, 0, fz);
    const r = Math.round(f3.dot(L.right) / texel) * texel;
    const u = Math.round(f3.dot(L.up) / texel) * texel;
    const fwd = f3.dot(L.dir);
    f3.copy(L.right).multiplyScalar(r).addScaledVector(L.up, u).addScaledVector(L.dir, fwd);
    key.target.position.copy(f3);
    key.position.copy(f3).addScaledVector(eng.stadium.sunDir, -95);
  }

  // support runner in space calls for the ball (small bubble above the head)
  eng.updateCallIcon(rf);

  // selected player: glowing ring + arrow above the head
  const c = eng.controlled;
  const showSel = (!rf || !!eng.netGuest) && !!c && c.state !== 'off' && eng.phase !== 'placekick' && eng.cfg.drill !== 'kicking' && eng.camMode !== 'try';
  if (c && showSel) {
    c.av.headPosition(eng.tmpV);
    eng.selector.place(c.x, c.z, eng.tmpV.y, eng.time, true);
    if (eng.nameFor !== c) {
      eng.nameFor = c;
      const g = eng.nameCanvas.getContext('2d')!;
      g.clearRect(0, 0, 256, 48);
      g.font = '800 26px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(0,0,0,0.75)';
      g.strokeText(c.name, 128, 26);
      g.fillStyle = '#ffffff';
      g.fillText(c.name, 128, 26);
      (eng.nameTag.material as THREE.SpriteMaterial).map!.needsUpdate = true;
    }
    eng.nameTag.visible = true;
    eng.nameTag.position.set(c.x, eng.tmpV.y + 1.15, c.z);
  } else {
    eng.selector.place(0, 0, 0, 0, false);
    eng.nameTag.visible = false;
  }
  // Pass markers over the players who would receive a left / right pass.
  const showMarks = !rf && !!c && b.carrier === c && c.side === 0 && (eng.phase === 'play' || eng.phase === 'kickoff');
  const crs = eng.camRightSign();
  ([-1, 1] as const).forEach((dir, i) => {
    const sp = eng.passMarks[i];
    const t = showMarks && c ? eng.passTarget(c, dir * crs, false) : undefined;
    sp.visible = !!t;
    if (t) {
      t.av.headPosition(eng.tmpV);
      sp.position.set(t.x, eng.tmpV.y + 0.75 + Math.sin(eng.time * 5 + i) * 0.06, t.z);
    }
  });
  // PASS pressed: ring the receiver at once (the same frame the finger lands)
  const pp = eng.passPrime && eng.time - eng.passPrime.t < 0.5 && b.carrier === c ? eng.passPrime.target : null;
  if (!pp) eng.passPrime = eng.passPrime && eng.time - eng.passPrime.t < 0.5 ? eng.passPrime : null;
  const tgt = !rf && b.state === 'pass' && b.pass ? b.pass.target : !rf ? pp : null;
  eng.targetRing.visible = !!tgt;
  if (tgt) eng.targetRing.position.set(tgt.x, 0.035, tgt.z);

  eng.particles.update(dt);
  if (!rf) eng.updateArc();
  else eng.arc.visible = false;
  eng.updateCamera(dt, rf);
  eng.updateRain(dt);
  eng.exciteBoost = Math.max(0, eng.exciteBoost - dt * 0.25);
  const bx = rf ? rf.bx : b.x;
  const excite = Math.max(eng.exciteBoost, eng.phase === 'play' || rf ? clamp((Math.abs(bx) - 22) / 26, 0, 1) * 0.8 : 0.1);
  eng.stadium.update(eng.time, excite, eng.camera);
  eng.post.render();
  // try clips: copy the frame straight after it's drawn
  eng.afterRender?.();
}

// ---------------------------------------------------------------- replay
export function startReplay(eng: MatchEngine, frames: ReplayFrame[], done: () => void) {
  if (frames.length < 10) return done();
  eng.replay = { frames, t: 0, done };
  eng.camMode = 'replay';
  eng.emit({ type: 'replay', active: true });
}

/** Called by the UI when the player taps to skip. */
export function skipReplay(eng: MatchEngine) {
  if (eng.replay) eng.replay.t = eng.replay.frames.length;
}

export function updateReplay(eng: MatchEngine, dt: number) {
  const r = eng.replay!;
  r.t += dt * 30 * REPLAY_SPEED;
  if (r.t >= r.frames.length - 1) {
    eng.replay = null;
    eng.camMode = 'game';
    eng.emit({ type: 'replay', active: false });
    r.done();
  }
}

export function replayFrame(eng: MatchEngine): ReplayFrame {
  const r = eng.replay!;
  const i = Math.min(Math.floor(r.t), r.frames.length - 1);
  const a = r.frames[i];
  const b = r.frames[Math.min(i + 1, r.frames.length - 1)];
  const u = r.t - i;
  const out: ReplayFrame = { p: new Float32Array(a.p), bx: a.bx + (b.bx - a.bx) * u, by: a.by + (b.by - a.by) * u, bz: a.bz + (b.bz - a.bz) * u, flying: a.flying };
  for (let k = 0; k < eng.players.length; k++) {
    const o = k * 6;
    out.p[o] = a.p[o] + (b.p[o] - a.p[o]) * u;
    out.p[o + 1] = a.p[o + 1] + (b.p[o + 1] - a.p[o + 1]) * u;
    // only fire one-shot triggers once per recorded frame
    if ((r as { lastIdx?: number }).lastIdx === i) out.p[o + 5] = -1;
  }
  (r as { lastIdx?: number }).lastIdx = i;
  return out;
}

export function updateArc(eng: MatchEngine) {
  const ka = eng.input.kickAim;
  const pos = eng.arc.geometry.attributes.position as THREE.BufferAttribute;
  if (eng.phase === 'placekick' && eng.placeSide === 0 && eng.ball.state === 'dead') {
    // Aim line for place kicks
    const b = eng.ball;
    const d = dirOf(0);
    const toPost = Math.atan2(-b.z, d * FIELD.tryX - b.x);
    const ang = toPost + (eng.placeAim * Math.PI) / 180;
    const D = dist(b.x, b.z, FIELD.tryX, 0) + 4;
    // only the first part of the flight: you still have to judge the rest (and the wind)
    for (let i = 0; i < 60; i++) {
      const u = (i / 59) * 0.32;
      pos.setXYZ(i, b.x + Math.cos(ang) * D * u, 0.2 + Math.sin(u * Math.PI) * D * 0.22, b.z + Math.sin(ang) * D * u);
    }
    pos.needsUpdate = true;
    eng.arc.visible = true;
    return;
  }
  const kk = eng.kickerNow();
  if (!ka.active || !kk) {
    eng.arc.visible = false;
    eng.kickRing.visible = false;
    return;
  }
  // Preview the actual flight (no skill error): arc + landing ring.
  let aim = ((ka.angle * Math.PI) / 180) * eng.camRightSign();
  let kdist = ka.dist;
  if (eng.kickTarget) {
    kdist = Math.hypot(eng.kickTarget.x - kk.x, eng.kickTarget.z - kk.z);
    aim = Math.atan2(eng.kickTarget.z - kk.z, (eng.kickTarget.x - kk.x) * dirOf(kk.side));
  }
  const v = eng.kickVelocity(kdist, aim, kk.side, ka.kind);
  let x = kk.x + dirOf(kk.side) * 0.5;
  let y = 0.7;
  let z = kk.z;
  let vx = v.vx;
  let vz = v.vz;
  let vy = v.vy;
  const step = ka.kind === 'grubber' ? 0.06 : 0.07;
  let landX = x;
  let landZ = z;
  let landed = false;
  for (let i = 0; i < 60; i++) {
    pos.setXYZ(i, x, Math.max(0.1, y), z);
    if (landed) continue;
    x += vx * step;
    z += vz * step;
    vy -= G * step;
    y += vy * step;
    if (ka.kind !== 'grubber' && vy < 0 && y <= 1.1) {
      landed = true;
      landX = x;
      landZ = z;
    } else if (ka.kind === 'grubber' && y <= 0.12) {
      y = 0.12;
      if (Math.abs(vy) > 1.2) {
        vy = -vy * GRUB_REST;
        vx *= GRUB_KEEP;
        vz *= GRUB_KEEP;
      } else {
        vy = 0;
        const f = Math.max(0, 1 - step * GRUB_FRICTION);
        vx *= f;
        vz *= f;
        if (Math.hypot(vx, vz) < 0.4) {
          landed = true;
          landX = x;
          landZ = z;
        }
      }
    }
    landX = x;
    landZ = z;
  }
  pos.needsUpdate = true;
  eng.arc.visible = true;
  eng.kickRing.visible = true;
  eng.kickRing.position.set(landX, 0.05, landZ);
  eng.kickRing.scale.setScalar(1 + Math.sin(eng.time * 6) * 0.06);
}

/** Rain: streaks falling in a box around the camera's target (weather = rain only). */
export function updateRain(eng: MatchEngine, dt: number) {
  if (eng.cfg.weather !== 'rain') return;
  const N = 1400;
  if (!eng.rain) {
    const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 70;
      const y = Math.random() * 30;
      const z = (Math.random() - 0.5) * 70;
      pos.set([x, y, z, x + 0.05, y + 0.7, z], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    eng.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbfd6ff, transparent: true, opacity: 0.35, depthWrite: false }));
    eng.rain.frustumCulled = false;
    eng.scene.add(eng.rain);
    eng.renderer.toneMappingExposure = 0.85;
  }
  const a = eng.rain.geometry.attributes.position as THREE.BufferAttribute;
  const arr = a.array as Float32Array;
  const fall = 24 * dt;
  for (let i = 0; i < N; i++) {
    const o = i * 6;
    arr[o + 1] -= fall;
    arr[o + 4] -= fall;
    if (arr[o + 1] < 0) {
      arr[o + 1] += 30;
      arr[o + 4] += 30;
    }
  }
  a.needsUpdate = true;
  eng.rain.position.set(eng.camLook.x, 0, eng.camLook.z);
}

export function updateCallIcon(eng: MatchEngine, rf: ReplayFrame | null) {
  const c = eng.ball.carrier;
  let show: P | null = null;
  if (!rf && c && c.side === 0 && c === eng.controlled && eng.phase === 'play' && eng.atBaseT < 0) {
    // re-evaluate a few times a second so the bubble doesn't flicker between runners
    if (eng.time - eng.callT > 0.35) {
      eng.callT = eng.time;
      const side = Math.abs(eng.input.moveX) > 0.3 ? Math.sign(eng.input.moveX) * eng.camRightSign() : c.z < 0 ? 1 : -1;
      const sp = eng.setPlay && eng.setPlay.targets.find((p) => p.state === 'free');
      if (sp) eng.callFor = sp;
      else {
        const t = eng.passTarget(c, side, false) ?? eng.passTarget(c, -side, false);
        const free = t && !eng.nearestOpponent(t, 4.5);
        eng.callFor = free ? t! : null;
      }
    }
    show = eng.callFor;
  }
  if (!show) {
    if (eng.callSprite) eng.callSprite.visible = false;
    return;
  }
  if (!eng.callSprite) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#eb8f48';
    g.beginPath();
    g.arc(32, 28, 22, 0, Math.PI * 2);
    g.moveTo(24, 46);
    g.lineTo(32, 60);
    g.lineTo(40, 46);
    g.fill();
    g.fillStyle = '#0b0f17';
    g.font = '900 32px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('!', 32, 30);
    const tex = new THREE.CanvasTexture(cv);
    eng.callSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    eng.callSprite.renderOrder = 6;
    eng.callSprite.scale.set(0.7, 0.7, 1);
    eng.scene.add(eng.callSprite);
  }
  show.av.headPosition(eng.tmpV);
  eng.callSprite.position.set(show.x, eng.tmpV.y + 0.75 + Math.sin(eng.time * 6) * 0.06, show.z);
  eng.callSprite.visible = true;
}

/** Critically damped follow of the camera's target point (SmoothDamp). */
export function smoothFocus(eng: MatchEngine, target: THREE.Vector3, dt: number): THREE.Vector3 {
  if (!eng.camFInit || dt <= 0) {
    if (!eng.camFInit) eng.camF.copy(target);
    eng.camFInit = true;
    return eng.sfOut.copy(eng.camF);
  }
  const T = 0.24;
  const w = 2 / T;
  const x = w * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const ch = eng.sfA.copy(eng.camF).sub(target);
  const temp = eng.sfB.copy(eng.camFV).addScaledVector(ch, w).multiplyScalar(dt);
  eng.camFV.addScaledVector(temp, -w).multiplyScalar(e);
  eng.camF.copy(target).add(ch.add(temp).multiplyScalar(e));
  return eng.sfOut.copy(eng.camF);
}

export function updateCamera(eng: MatchEngine, dt: number, rf: ReplayFrame | null) {
  const b = eng.ball;
  eng.camModeT += dt;
  eng.tackleZoomT = Math.max(0, eng.tackleZoomT - dt);
  const raw = eng.craw.set(b.x, 0, b.z);
  if (b.carrier) raw.set(b.carrier.x, 0, b.carrier.z);
  else if (b.state === 'pass' && b.pass) raw.set(b.pass.target.x, 0, b.pass.target.z);
  else if (b.state === 'air') {
    // kicks: track between the ball and where it will come down
    const land = eng.predictLanding();
    if (land) raw.set((b.x + land.x) / 2, 0, (b.z + land.z) / 2);
  }
  const focus = eng.smoothFocus(raw, dt);
  let pos: THREE.Vector3;
  let look: THREE.Vector3;
  let rate = 3.2;
  const fp = eng.camFocus;
  if (eng.camMode === 'intro') {
    // Cinematic: aerial approach from outside the ground, a sweep over the roof, then down to pitch
    // level by the tunnel as the teams walk out. 9 s, skippable.
    eng.introT += dt;
    const T = eng.introT;
    if (T > 9) eng.skipIntro();
    const { radius: R, top } = eng.stadium.bounds;
    const ease = (x: number) => x * x * (3 - 2 * x);
    if (T < 3.2) {
      // 1. high and wide, drifting in towards the ground
      const k = ease(T / 3.2);
      const a = -2.2 + k * 0.5;
      const d = R * (2.6 - k * 0.9);
      pos = eng.cpos.set(Math.cos(a) * d, top + 70 - k * 25, Math.sin(a) * d);
      look = eng.clook.set(0, top * 0.3, 0);
      rate = T < 0.1 ? 60 : 2.2;
    } else if (T < 6) {
      // 2. sweep low over the roof edge into the bowl
      // stay above the roof until well inside the bowl, then drop towards the pitch
      const k = ease((T - 3.2) / 2.8);
      const a = -1.7 + k * 0.9;
      const d = R * 1.7 + (48 - R * 1.7) * Math.min(1, k * 1.5);
      const drop = ease(Math.max(0, (k - 0.6) / 0.4));
      pos = eng.cpos.set(Math.cos(a) * d, top + 16 - drop * (top + 2), Math.sin(a) * d * 0.75);
      look = eng.clook.set(0, 2, -6 * k);
      rate = 2;
    } else {
      // 3. pitch level beside the tunnel, the teams walking out past the camera
      const k = ease(Math.min(1, (T - 6) / 3));
      pos = eng.cpos.set(9 - k * 3, 1.7 + (1 - k) * 2, -FIELD.halfW + 4 + k * 3);
      look = eng.clook.set(-1, 1.4, -FIELD.halfW - 6 + k * 8);
      rate = 2.4;
    }
  } else if (eng.camMode === 'replay' && rf) {
    // low side-on tracking shot
    const side = rf.bz < 15 ? 1 : -1;
    pos = eng.cpos.set(rf.bx - 7, 3.2, rf.bz + side * 11);
    look = eng.clook.set(rf.bx + 1, 1.1, rf.bz);
    rate = 4;
  } else if (eng.camMode === 'try' && fp) {
    // first a slow orbit of the scorer, then a shot from the field of play with him in front of the
    // celebrating crowd behind the try line
    const d = fp.x >= 0 ? 1 : -1;
    if (eng.camModeT < 1.6) {
      const a = 0.6 + eng.camModeT * 0.35;
      pos = eng.cpos.set(fp.x + Math.cos(a) * 5.5, 1.9, fp.z + Math.sin(a) * 5.5);
      look = eng.clook.set(fp.x, 1.0, fp.z);
      rate = 2.5;
    } else {
      const k = Math.min(1, (eng.camModeT - 1.6) / 3);
      pos = eng.cpos.set(fp.x - d * (9 - k * 2.5), 1.6 + k * 0.6, fp.z * 0.85 - 2.5);
      look = eng.clook.set(fp.x + d * 22, 4.5, fp.z * 0.6);
      rate = 1.8;
    }
  } else if (eng.camMode === 'kickoff' && fp) {
    const d = dirOf(fp.side);
    pos = eng.cpos.set(fp.x + d * 4.5, 1.7, fp.z + 3.2);
    look = eng.clook.set(fp.x, 1.2, fp.z);
    rate = 4;
  } else if (eng.camMode === 'placekick') {
    const d = dirOf(eng.placeSide);
    const toPost = new THREE.Vector3(d * FIELD.tryX - b.x, 0, -b.z).normalize();
    const flying = b.state === 'air';
    pos = eng.cpos.set(b.x, flying ? 2.6 : 1.55, b.z).addScaledVector(toPost, flying ? -5 : -4.2);
    if (flying) pos.copy(eng.camPos).lerp(new THREE.Vector3(b.x, b.y * 0.6 + 2, b.z).addScaledVector(toPost, -9), 0.5);
    look = eng.clook.set(d * FIELD.tryX, 4.5, 0);
    if (flying) look = new THREE.Vector3(b.x, b.y, b.z).lerp(look, 0.4);
    rate = flying ? 3 : 5;
  } else if (eng.camMode === 'setpiece' && eng.phase === 'lineout') {
    // from beyond the touchline, behind the thrower, looking down the line of jumpers
    const { x: lx, s: sg } = eng.loGeo;
    pos = eng.cpos.set(lx - 6.5, 4.6, sg * (FIELD.halfW + 9));
    look = eng.clook.set(lx + 1, 1.8, sg * 26);
    rate = 3.5;
  } else if (eng.camMode === 'setpiece' && eng.phase === 'scrum') {
    // low, side-on broadcast angle on the tunnel, easing in once the packs engage
    const sx = eng.scrum ? eng.scrum.x : b.x;
    const sz = eng.scrum ? eng.scrum.z : b.z - 0.8;
    const near = eng.scrum ? 6.2 : 8;
    pos = eng.cpos.set(sx - 1.2, eng.scrum ? 1.9 : 2.6, sz + (sz > 0 ? -near : near));
    look = eng.clook.set(sx, 0.55, sz);
    rate = 2.2;
  } else if (eng.phase === 'halftime' || eng.phase === 'fulltime') {
    // establishing shot: a slow, high orbit of the whole ground
    const { radius: R, top } = eng.stadium.bounds;
    const a = eng.time * 0.05;
    pos = eng.cpos.set(Math.cos(a) * R * 1.45, top + 48, Math.sin(a) * R * 1.2);
    look = eng.clook.set(0, 0, 0);
    rate = 1.5;
  } else {
    const mode = eng.cfg.camera;
    const tight = eng.phase === 'ruck' || eng.phase === 'maul' || eng.tackleZoomT > 0;
    if (mode === 'sideline') {
      pos = eng.cpos.set(focus.x * 0.92, tight ? 16 : 22, focus.z * 0.3 + (tight ? 34 : 44));
      look = eng.clook.set(focus.x, 0, focus.z * 0.6);
    } else if (mode === 'close') {
      pos = eng.cpos.set(focus.x - (tight ? 6.5 : 8), tight ? 3.4 : 4.2, focus.z * 0.92);
      look = eng.clook.set(focus.x + 8, 1, focus.z);
    } else {
      // Low broadcast camera: ~12m behind and 7m above the carrier, looking down the pitch to the try line.
      // Steady broadcast view behind your team: follows the ball, only partly sideways, no zooming.
      // Broadcast view from behind your team: far enough back and high enough to read the whole line.
      // Lead a few metres in the direction of attack, pull back when the ball is wide,
      // tighten in for rucks and mauls.
      const att = dirOf(eng.possession());
      const lead = att * 4;
      const wide = clamp((Math.abs(focus.z) - 10) / 22, 0, 1);
      const zoom = (tight ? 0.84 : 1) * (1 + wide * 0.22);
      eng.camZoom += (zoom - eng.camZoom) * Math.min(1, dt * 1.5);
      const zz = eng.camZoom;
      // keep the ball in the middle of the screen even out wide
      pos = eng.cpos.set(focus.x + lead * 0.5 - 18 * zz, 10.5 * zz, focus.z * 0.72);
      look = eng.clook.set(focus.x + lead + 10, 0.5, focus.z * 0.94);
    }
    if (b.state === 'air' && b.kicker) pos.y += Math.min(5, b.y * 0.3);
    rate = 3.2;
  }
  const k = 1 - Math.exp(-dt * rate);
  eng.camPos.lerp(pos, k);
  eng.camLook.lerp(look, k);
  eng.camera.position.copy(eng.camPos);
  eng.camera.lookAt(eng.camLook);
  // small impact shake (big hits, scrum engage): a few centimetres, gone in ~0.3s
  if (eng.camShake > 0.001 && !rf) {
    const s = eng.camShake * eng.camShake * 0.09;
    eng.camera.position.x += Math.sin(eng.time * 71) * s;
    eng.camera.position.y += Math.sin(eng.time * 53 + 1) * s;
    eng.camera.rotation.z += Math.sin(eng.time * 37 + 2) * s * 0.06;
    eng.camShake = Math.max(0, eng.camShake - dt * 3.2);
  }
}

/** Right/up axes of the shadow light, for snapping the shadow map to whole texels. */
function basisFor(dir: THREE.Vector3) {
  const d = dir.clone().normalize();
  const right = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, d).normalize();
  return { dir: d, right, up };
}
