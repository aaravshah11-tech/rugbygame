/**
 * Procedural rugby pass and catch, laid over the running legs (upper body only).
 *
 * Pass: the ball is carried two-handed from the hip on the far side; hips, spine and shoulders turn
 * towards the receiver while both arms swing the ball across the body; the ball leaves on the frame
 * the arms point at him (PASS_TIMING.release); then the arms extend and the wrists flick through so
 * the fingers point at the receiver. Both hands stay on the ball the whole time (two-bone arm IK).
 * The same code mirrors itself for left and right: only the sign of the turn and the start hip change.
 *
 * Catch: as the ball comes in, the receiver turns his chest and both hands towards it, palms facing
 * the ball, and closes on it in stride.
 *
 * Everything is worked out in the model's own space (facing +Z, left = +X, up = +Y), so the player's
 * size, heading and non-uniform build scale don't matter.
 */
import * as THREE from 'three';
import { findBone } from './assets';
import { PASS_TIMING, type PassKind } from '../passMotion';

interface Arm {
  up: THREE.Object3D;
  fore: THREE.Object3D;
  hand: THREE.Object3D;
  /** +1 left arm (model +X side), -1 right */
  side: 1 | -1;
  /** finger direction and palm normal in the hand bone's own space */
  fingerL: THREE.Vector3;
  palmL: THREE.Vector3;
}

/** per kind: how far the torso turns towards the receiver, the counter-turn first, the swing */
const STYLE: Record<PassKind, { turn: number; maxTurn: number; wind: number; windAt: number; reach: number; dy: number; flick: number }> = {
  // tiny flick off the chest: little turn, hands start near the chest
  pop: { turn: 0.32, maxTurn: 0.55, wind: 0.04, windAt: 0.3, reach: 0.42, dy: -0.1, flick: 0.6 },
  // standard pass: hips and shoulders open towards him
  pass: { turn: 0.5, maxTurn: 1.0, wind: 0.2, windAt: 0.45, reach: 0.52, dy: -0.08, flick: 1 },
  // long: big wind-up away from the target, more rotation, longer arms
  long: { turn: 0.66, maxTurn: 1.35, wind: 0.52, windAt: 0.52, reach: 0.58, dy: -0.04, flick: 1.2 },
};

const Y = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** after the release the arms stay extended at the receiver, then relax back into the run */
const RELAX_FROM = -0.03;
const RELAX_TO = 0.16;
/** finger direction while holding (forward and up around the ball), turning to the receiver on the flick */
function fingersOf(ball: THREE.Vector3, chest: THREE.Vector3, aimDir: THREE.Vector3, t: number, release: number, flick: number) {
  const toBall = new THREE.Vector3().subVectors(ball, chest).setY(0);
  if (toBall.lengthSq() < 1e-6) toBall.copy(aimDir);
  toBall.normalize();
  const after = smooth(release - 0.01, release + 0.07, t);
  const hold = toBall.multiplyScalar(0.75).addScaledVector(Y, 0.55).normalize();
  const fl = new THREE.Vector3().copy(aimDir).addScaledVector(Y, -0.08 * flick).normalize();
  return hold.lerp(fl, after).normalize();
}
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class PassRig {
  private hips: THREE.Object3D | null;
  private spine: THREE.Object3D | null;
  private chest: THREE.Object3D | null;
  private neck: THREE.Object3D | null;
  private head: THREE.Object3D | null;
  private arms: Arm[] = [];
  private touched: THREE.Object3D[] = [];
  /** finger joints and their straight (bind) rotations: the hands open on the follow-through */
  private fingers: { bone: THREE.Object3D; rest: THREE.Quaternion }[] = [];
  private saved: THREE.Quaternion[] = [];
  private u: number;
  private inv = new THREE.Matrix4();
  // scratch
  private m = new THREE.Matrix4();
  private q1 = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private s = new THREE.Vector3();

  // ---- pass state
  private pass: { kind: PassKind; sigma: number; t: number; aim: THREE.Vector3 | null; aimDir: THREE.Vector3 } | null = null;
  /** where the ball is (world) while it's in the passer's hands */
  readonly ballWorld = new THREE.Vector3();
  holding = false;
  private palmDir = new THREE.Vector3();

  // ---- tackle wrap / jackal hands (world targets)
  private wrap: { a: THREE.Vector3; b: THREE.Vector3; w: number } | null = null;

  // ---- catch state
  private reach: { ball: THREE.Vector3; eta: number; w: number; caught: number } | null = null;
  readonly handsWorld = new THREE.Vector3();

  constructor(private inner: THREE.Object3D, height: number) {
    this.u = height / 1.83;
    this.hips = findBone(inner, 'Hips');
    this.spine = findBone(inner, 'Spine');
    this.chest = findBone(inner, 'Chest') ?? this.spine;
    this.neck = findBone(inner, 'Neck');
    this.head = findBone(inner, 'Head');
    inner.updateMatrixWorld(true);
    this.refresh();
    for (const [k, side] of [['L', 1], ['R', -1]] as const) {
      const up = findBone(inner, `${k}Arm`);
      const fore = findBone(inner, `${k}ForeArm`);
      const hand = findBone(inner, `${k}Hand`);
      if (!up || !fore || !hand) continue;
      const kid = (re: RegExp) => hand.children.find((c) => re.test(c.name));
      const mid = kid(/middle1$/i) ?? kid(/index1$/i) ?? hand.children[0];
      const idx = kid(/index1$/i);
      const pinky = kid(/pinky1$/i) ?? kid(/ring1$/i);
      // finger direction in the hand's space; without finger bones, carry on along the forearm
      const fingerL = mid ? mid.position.clone().normalize() : this.toLocalDir(hand, this.v1.subVectors(this.mp(hand, this.v2), this.mp(fore, this.v3)));
      let palmL: THREE.Vector3;
      if (idx && pinky) palmL = new THREE.Vector3().crossVectors(fingerL, idx.position.clone().sub(pinky.position)).normalize();
      else palmL = new THREE.Vector3().crossVectors(fingerL, Math.abs(fingerL.y) < 0.9 ? Y : new THREE.Vector3(1, 0, 0)).normalize();
      // hanging arms (idle): palms face the thighs, i.e. in towards the body's centre line
      const handM = this.mp(hand, this.v1);
      const palmM = this.toModelDir(hand, palmL.clone());
      if (palmM.x * Math.sign(handM.x || side) > 0) palmL.negate();
      this.arms.push({ up, fore, hand, side, fingerL, palmL });
    }
    // straight fingers from the bind pose (the run's hands are half-closed)
    let skel: THREE.Skeleton | null = null;
    inner.traverse((o) => {
      if (!skel && (o as THREE.SkinnedMesh).isSkinnedMesh) skel = (o as THREE.SkinnedMesh).skeleton;
    });
    if (skel) {
      const sk = skel as THREE.Skeleton;
      const restW = (b: THREE.Object3D) => {
        const i = sk.bones.indexOf(b as THREE.Bone);
        return i < 0 ? null : sk.boneInverses[i].clone().invert();
      };
      for (const arm of this.arms)
        arm.hand.traverse((b) => {
          if (b === arm.hand || !b.parent) return;
          const w = restW(b);
          const pw = restW(b.parent);
          if (!w || !pw) return;
          const local = pw.invert().multiply(w);
          const q = new THREE.Quaternion();
          local.decompose(new THREE.Vector3(), q, new THREE.Vector3());
          this.fingers.push({ bone: b, rest: q });
        });
    }
    this.touched = [this.hips, this.spine, this.chest, this.neck, this.head, ...this.arms.flatMap((a) => [a.up, a.fore, a.hand]), ...this.fingers.map((f) => f.bone)].filter(
      (b, i, all): b is THREE.Object3D => !!b && all.indexOf(b) === i,
    );
    this.saved = this.touched.map(() => new THREE.Quaternion());
  }

  get ok() {
    return this.arms.length === 2 && !!this.chest;
  }
  get passing() {
    return !!this.pass;
  }
  get reaching() {
    return !!this.reach;
  }

  // ------------------------------------------------------------------ controls

  startPass(kind: PassKind, toLeft: boolean) {
    const sigma = toLeft ? 1 : -1;
    // default line (replays, drills): flat across and a little back
    this.pass = { kind, sigma, t: 0, aim: null, aimDir: new THREE.Vector3(sigma * 0.95, 0, -0.3).normalize() };
    this.holding = true;
  }
  /** the point the ball is going to (world), every frame while passing */
  setAim(world: THREE.Vector3 | null) {
    if (!this.pass) return;
    if (!world) this.pass.aim = null;
    else (this.pass.aim ??= new THREE.Vector3()).copy(world);
  }
  /** keep the motion locked to the engine's release (seconds since PASS was pressed) */
  syncClock(t: number) {
    if (this.pass) this.pass.t = Math.max(this.pass.t, t);
  }
  /** incoming ball (world) and seconds until it arrives; null once it's caught or gone */
  setReach(ball: THREE.Vector3 | null, eta = 0) {
    if (ball) {
      if (!this.reach) this.reach = { ball: ball.clone(), eta, w: 0, caught: 0 };
      this.reach.ball.copy(ball);
      this.reach.eta = eta;
    } else if (this.reach && this.reach.caught === 0) {
      // the hands close on it and give way to the carry over a few frames
      if (this.reach.w > 0.3 && this.reach.eta < 0.12) this.reach.caught = 0.0001;
      else this.reach = null;
    }
  }
  /** both hands to two points (world), blended in by w (0..1); null lets go */
  setWrap(a: THREE.Vector3 | null, b: THREE.Vector3 | null, w: number) {
    if (!a || !b || w <= 0) {
      this.wrap = null;
      return;
    }
    if (!this.wrap) this.wrap = { a: a.clone(), b: b.clone(), w };
    this.wrap.a.copy(a);
    this.wrap.b.copy(b);
    this.wrap.w = w;
  }
  cancel() {
    this.pass = null;
    this.reach = null;
    this.holding = false;
  }

  // ------------------------------------------------------------------ per frame (after the mixer)

  update(dt: number) {
    if (!this.ok || (!this.pass && !this.reach && !this.wrap)) return;
    this.inner.updateMatrixWorld(true);
    this.refresh();
    this.touched.forEach((b, i) => this.saved[i].copy(b.quaternion));
    let w = 0;
    if (this.pass) w = this.updatePass(dt);
    else if (this.reach) w = this.updateReach(dt);
    else if (this.wrap) w = this.updateWrap();
    // blend the solved pose over the animated one
    if (w < 1) this.touched.forEach((b, i) => b.quaternion.copy(this.saved[i].slerp(b.quaternion, w)));
    this.inner.updateMatrixWorld(true);
    // the ball sits between the palms, wherever the blended hands actually are
    if ((this.pass && this.holding) || (this.reach && this.reach.caught > 0)) {
      const L = this.mp(this.arms[0].hand, new THREE.Vector3());
      const R = this.mp(this.arms[1].hand, new THREE.Vector3());
      const mid = L.add(R).multiplyScalar(0.5);
      if (this.pass) mid.addScaledVector(this.palmDir, 0.05 * this.u);
      (this.pass ? this.ballWorld : this.handsWorld).copy(mid).applyMatrix4(this.inner.matrixWorld);
    }
  }

  private updatePass(dt: number) {
    const P = this.pass!;
    P.t += dt;
    const T = PASS_TIMING[P.kind];
    const S = STYLE[P.kind];
    const t = P.t;
    if (t > T.total + RELAX_TO) {
      this.pass = null;
      this.holding = false;
      return 0;
    }
    const w = smooth(0, 0.045, t + 0.016) * (1 - smooth(T.total + RELAX_FROM, T.total + RELAX_TO, t));
    const u = this.u;
    // where he's passing: a flat line from the chest
    const C = this.mp(this.chest!, this.v1).clone();
    if (P.aim) {
      const a = this.v2.copy(P.aim).applyMatrix4(this.toModel());
      a.sub(C).setY(0);
      if (a.lengthSq() > 0.01) P.aimDir.copy(a.normalize());
    }
    const theta = Math.atan2(P.aimDir.x, P.aimDir.z); // + = to his left
    const sigma = Math.sign(theta) || P.sigma;
    // ---- torso: counter-turn, then hips and shoulders open towards the receiver
    const tw = T.release * S.windAt;
    const turnTo = clamp(theta * S.turn, -S.maxTurn, S.maxTurn);
    const wind = -sigma * S.wind;
    let phi: number;
    if (t < tw) phi = wind * easeInOut(t / tw);
    else if (t < T.release) phi = wind + (turnTo - wind) * easeInOut((t - tw) / (T.release - tw));
    else phi = turnTo * (1 + 0.08 * smooth(T.release, T.total, t));
    this.yaw(this.hips, phi * 0.22);
    this.yaw(this.spine, phi * 0.33);
    if (this.chest !== this.spine) this.yaw(this.chest, phi * 0.45);
    // chest up and head up through the pass (the run leans forward): passers look at the target
    const up = smooth(0, tw + 0.02, t) * (P.kind === 'pop' ? 0.7 : 1);
    this.pitch(this.spine, -0.11 * up, phi * 0.33);
    this.pitch(this.chest, -0.12 * up, phi);
    // eyes on the receiver from the first frame
    const look = clamp(theta - phi, -1.1, 1.1);
    this.yaw(this.neck, look * 0.35);
    this.yaw(this.head, look * 0.5);
    this.pitch(this.head, -0.1 * up, theta);

    // ---- the ball's path (model space), in the turned torso's frame
    const C2 = this.mp(this.chest!, this.v1);
    const rot = this.q1.setFromAxisAngle(Y, phi);
    const torso = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x * u, y * u, z * u).applyQuaternion(rot).add(C2);
    // held in close at waist height on the far side, both hands on it
    const hip = torso(-sigma * 0.16, -0.34, 0.15, new THREE.Vector3());
    const windPt =
      P.kind === 'pop' ? torso(-sigma * 0.07, -0.24, 0.24, new THREE.Vector3()) : P.kind === 'long' ? torso(-sigma * 0.27, -0.3, -0.01, new THREE.Vector3()) : torso(-sigma * 0.2, -0.32, 0.09, new THREE.Vector3());
    const rel = new THREE.Vector3().copy(P.aimDir).multiplyScalar(S.reach * u).add(C2);
    rel.y += S.dy * u;
    // follow-through: arms extended at the receiver
    const follow = new THREE.Vector3().copy(P.aimDir).multiplyScalar((S.reach + 0.17) * u).add(C2);
    follow.y += (S.dy + 0.03) * u;
    const ball = new THREE.Vector3();
    if (t < tw) ball.lerpVectors(P.kind === 'pop' ? windPt : hip, windPt, easeInOut(t / tw));
    else if (t < T.release) {
      // swing across the front of the body: around the chest, not through it
      const k = easeInOut((t - tw) / (T.release - tw));
      const a0 = Math.atan2(windPt.x - C2.x, windPt.z - C2.z);
      const a1 = Math.atan2(rel.x - C2.x, rel.z - C2.z);
      let da = a1 - a0;
      // go the way that passes in front of him (through +Z)
      if (Math.sign(da) !== sigma && Math.abs(da) > 0.01) da += sigma * Math.PI * 2;
      const r0 = Math.hypot(windPt.x - C2.x, windPt.z - C2.z);
      const r1 = Math.hypot(rel.x - C2.x, rel.z - C2.z);
      const a = a0 + da * k;
      const r = r0 + (r1 - r0) * k + Math.sin(k * Math.PI) * 0.05 * u;
      ball.set(C2.x + Math.sin(a) * r, windPt.y + (rel.y - windPt.y) * k + Math.sin(k * Math.PI) * 0.04 * u, C2.z + Math.cos(a) * r);
    } else ball.lerpVectors(rel, follow, smooth(T.release, T.release + 0.09, t));
    this.holding = t < T.release;
    this.palmDir.copy(fingersOf(ball, C2, P.aimDir, t, T.release, S.flick));

    // ---- both hands on the ball (sides of it, palms in); after the release, a wrist flick
    const toBall = this.v3.subVectors(ball, C2).setY(0);
    if (toBall.lengthSq() < 1e-6) toBall.copy(P.aimDir);
    toBall.normalize();
    const n = this.v4.crossVectors(Y, toBall).normalize(); // to the ball's left
    const after = smooth(T.release - 0.01, T.release + 0.07, t);
    // palms on the sides of the (real-size) ball; they come together a little as the arms extend
    const spread = (0.088 - 0.03 * after) * u;
    const fingers = fingersOf(ball, C2, P.aimDir, t, T.release, S.flick);
    for (const arm of this.arms) {
      const s = arm.side;
      // the wrists sit back along the fingers so the palms, not the wrists, are on the ball
      const target = new THREE.Vector3().copy(ball).addScaledVector(n, s * spread).addScaledVector(fingers, -0.06 * u);
      const pole = torso(s * 0.45, -0.55, -0.2, new THREE.Vector3());
      this.solveArm(arm, target, pole);
      // palms face the ball; after the release they turn down and in, fingers pointing at the target
      const palm = new THREE.Vector3().copy(n).multiplyScalar(-s).lerp(new THREE.Vector3(0, -1, 0).addScaledVector(n, -s * 0.35), after * 0.85).normalize();
      this.orientHand(arm, fingers, palm);
    }
    // open hands on the follow-through (no claw): fingers straighten towards the bind pose
    const open = after * 0.85;
    if (open > 0.01) for (const f of this.fingers) f.bone.quaternion.slerp(f.rest, open);
    return w;
  }

  private updateReach(dt: number) {
    const R = this.reach!;
    const u = this.u;
    if (R.caught > 0) {
      R.caught += dt;
      if (R.caught > 0.2) {
        this.reach = null;
        return 0;
      }
    }
    // hands up as a target from ~0.9 s out, then take it in front of the chest
    const target = clamp((0.9 - R.eta) / 0.3, 0, 1);
    const track = smooth(0.35, 0.05, R.eta);
    R.w = R.caught > 0 ? Math.max(0, 1 - R.caught / 0.2) : Math.max(R.w, target);
    if (R.w <= 0) return 0;
    const C = this.mp(this.chest!, this.v1).clone();
    const b = this.v2.copy(R.ball).applyMatrix4(this.toModel());
    const flat = this.v3.subVectors(b, C).setY(0);
    const theta = flat.lengthSq() > 1e-4 ? Math.atan2(flat.x, flat.z) : 0;
    const phi = clamp(theta * 0.45, -0.65, 0.65) * R.w;
    this.yaw(this.hips, phi * 0.15);
    this.yaw(this.spine, phi * 0.35);
    if (this.chest !== this.spine) this.yaw(this.chest, phi * 0.5);
    const look = clamp(theta - phi, -1, 1) * R.w;
    this.yaw(this.neck, look * 0.35);
    this.yaw(this.head, look * 0.5);
    const C2 = this.mp(this.chest!, this.v1);
    // a target in front of the chest, turned towards the ball; in the last moments the hands go a
    // little out to meet it, but the catch is made in front of the chest
    const dir = this.v3.subVectors(b, C2);
    dir.normalize();
    const fwdT = new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi));
    const flatB = new THREE.Vector3(dir.x, 0, dir.z);
    if (flatB.lengthSq() < 1e-6) flatB.copy(fwdT);
    flatB.normalize();
    const centre = new THREE.Vector3()
      .copy(C2)
      .addScaledVector(fwdT, 0.36 * u)
      .addScaledVector(flatB, 0.1 * u * track);
    centre.y = C2.y - 0.04 * u + clamp(dir.y, -0.5, 0.5) * 0.1 * u * track;
    this.handsWorld.copy(centre).applyMatrix4(this.inner.matrixWorld);
    const toBall = this.v4.copy(flatB);
    if (toBall.lengthSq() < 1e-6) toBall.set(0, 0, 1);
    toBall.normalize();
    const n = new THREE.Vector3().crossVectors(Y, toBall).normalize();
    const close = smooth(0.25, 0, R.eta);
    const spread = (0.11 - 0.025 * close) * u;
    const rot = this.q1.setFromAxisAngle(Y, phi);
    for (const arm of this.arms) {
      const s = arm.side;
      const tgt = new THREE.Vector3().copy(centre).addScaledVector(n, s * spread);
      const pole = new THREE.Vector3(s * 0.45 * u, -0.5 * u, -0.25 * u).applyQuaternion(rot).add(C2);
      this.solveArm(arm, tgt, pole);
      // palms to the ball, fingers up and out: a target for the passer
      const fingers = new THREE.Vector3().copy(toBall).multiplyScalar(0.55).addScaledVector(Y, 0.8).addScaledVector(n, s * 0.2).normalize();
      const palm = new THREE.Vector3().subVectors(centre, tgt).addScaledVector(toBall, 0.04 * u).normalize();
      this.orientHand(arm, fingers, palm);
    }
    return R.w;
  }

  /** arms round the carrier's thighs (or hands on the ball over a ruck): two-bone IK to each target */
  private updateWrap() {
    const W = this.wrap!;
    const a = this.v1.copy(W.a).applyMatrix4(this.toModel()).clone();
    const b = this.v2.copy(W.b).applyMatrix4(this.toModel()).clone();
    // left hand (+X in model space) takes the target on his left
    const [tl, tr] = a.x >= b.x ? [a, b] : [b, a];
    const u = this.u;
    for (const arm of this.arms) {
      const tgt = arm.side > 0 ? tl : tr;
      const S = this.mp(arm.up, this.v3);
      // elbows out and up: round the body, not through it
      const pole = new THREE.Vector3(S.x + arm.side * 0.5 * u, S.y + 0.15 * u, S.z - 0.1 * u);
      this.solveArm(arm, tgt, pole);
      // palms in towards the other hand, fingers on past the target
      const other = arm.side > 0 ? tr : tl;
      const f = new THREE.Vector3().subVectors(tgt, S).normalize();
      const palm = new THREE.Vector3().subVectors(other, tgt).normalize();
      this.orientHand(arm, f, palm);
    }
    return W.w;
  }

  // ------------------------------------------------------------------ helpers (model space)

  private refresh() {
    this.inv.copy(this.inner.matrixWorld).invert();
  }
  private toModel() {
    return this.inv;
  }
  /** position of a bone in model space */
  private mp(o: THREE.Object3D, out: THREE.Vector3) {
    return out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(this.inv);
  }
  /** orientation of an object in model space */
  private mq(o: THREE.Object3D, out: THREE.Quaternion) {
    this.m.multiplyMatrices(this.inv, o.matrixWorld).decompose(this.v4.clone(), out, this.s);
    return out;
  }
  private toModelDir(o: THREE.Object3D, v: THREE.Vector3) {
    return v.applyQuaternion(this.mq(o, new THREE.Quaternion())).normalize();
  }
  private toLocalDir(o: THREE.Object3D, v: THREE.Vector3) {
    return v.clone().applyQuaternion(this.mq(o, new THREE.Quaternion()).invert()).normalize();
  }
  /** rotate a bone by a model-space rotation about its own joint */
  private rotateModel(bone: THREE.Object3D, R: THREE.Quaternion) {
    const pq = this.mq(bone.parent!, new THREE.Quaternion());
    const d = pq.clone().invert().multiply(R).multiply(pq);
    bone.quaternion.premultiply(d);
    bone.updateMatrixWorld(true);
  }
  private yaw(bone: THREE.Object3D | null, a: number) {
    if (!bone || Math.abs(a) < 1e-5) return;
    this.rotateModel(bone, this.q2.setFromAxisAngle(Y, a));
  }
  /** lean forward (about the turned body's left axis) */
  private pitch(bone: THREE.Object3D | null, a: number, heading: number) {
    if (!bone || Math.abs(a) < 1e-5) return;
    const axis = new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, heading);
    this.rotateModel(bone, new THREE.Quaternion().setFromAxisAngle(axis, a));
  }
  /** two-bone IK: shoulder-elbow-wrist to the target, elbow towards the pole */
  private solveArm(arm: Arm, target: THREE.Vector3, pole: THREE.Vector3) {
    const S = this.mp(arm.up, new THREE.Vector3());
    const E = this.mp(arm.fore, new THREE.Vector3());
    const W = this.mp(arm.hand, new THREE.Vector3());
    const a = S.distanceTo(E);
    const b = E.distanceTo(W);
    const dir = new THREE.Vector3().subVectors(target, S);
    const d = clamp(dir.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.999);
    dir.normalize();
    const x = (a * a + d * d - b * b) / (2 * d);
    const h = Math.sqrt(Math.max(0, a * a - x * x));
    const pv = new THREE.Vector3().subVectors(pole, S);
    pv.addScaledVector(dir, -pv.dot(dir));
    if (pv.lengthSq() < 1e-8) pv.set(0, -1, 0).addScaledVector(dir, -dir.y);
    pv.normalize();
    const Ed = new THREE.Vector3().copy(S).addScaledVector(dir, x).addScaledVector(pv, h);
    this.rotateModel(arm.up, this.q2.setFromUnitVectors(E.sub(S).normalize(), Ed.sub(S).normalize()));
    const E2 = this.mp(arm.fore, new THREE.Vector3());
    const W2 = this.mp(arm.hand, new THREE.Vector3());
    const Tc = new THREE.Vector3().copy(S).addScaledVector(dir, d);
    this.rotateModel(arm.fore, this.q2.setFromUnitVectors(W2.sub(E2).normalize(), Tc.sub(E2).normalize()));
  }
  /** turn the hand so its fingers point along `fingers` with the palm facing `palm` (model space) */
  private orientHand(arm: Arm, fingers: THREE.Vector3, palm: THREE.Vector3) {
    const f = fingers.clone().normalize();
    const p = palm.clone().addScaledVector(f, -palm.dot(f));
    if (p.lengthSq() < 1e-6) return;
    p.normalize();
    const c = new THREE.Vector3().crossVectors(f, p);
    const fl = arm.fingerL;
    const pl = arm.palmL.clone().addScaledVector(fl, -arm.palmL.dot(fl)).normalize();
    const cl = new THREE.Vector3().crossVectors(fl, pl);
    const Md = new THREE.Matrix4().makeBasis(f, p, c);
    const Ml = new THREE.Matrix4().makeBasis(fl, pl, cl);
    const Qd = new THREE.Quaternion().setFromRotationMatrix(Md.multiply(Ml.transpose()));
    const pq = this.mq(arm.hand.parent!, new THREE.Quaternion());
    arm.hand.quaternion.copy(pq.invert().multiply(Qd));
    arm.hand.updateMatrixWorld(true);
  }
}
