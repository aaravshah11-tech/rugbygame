import type { AnimName } from '../view/assets';
/** Contact: the ball carrier, fends, tackles, offloads and what happens after a hit. */
import * as Fun from './fun';
import type { MatchEngine } from '../engine';
import { audio } from '../../util/audio';
import { haptic } from '../../util/haptics';
import { clamp, rand } from '../../util/rng';
import { CFG } from '../gameConfig';
import * as Brain from './brain';
import * as Rules from './rules';
import * as Subs from './subs';
import * as Atmos from './atmos';
import { FIELD } from '../field';
import { dirOf, dist, line, other } from './shared';
import type { P } from './shared';

export function updateCarrier(eng: MatchEngine, dt: number, c: P) {
  const d = dirOf(c.side);
  // Try line
  if (c.x * d >= FIELD.tryX && Math.abs(c.z) < FIELD.halfW) {
    // held up: a CPU defender right on him gets under the ball
    if (c.side === 0 && !eng.cfg.live && !eng.cfg.drill && heldUp(eng, c)) return;
    eng.scoreTry(c);
    return;
  }
  // Carried into own in-goal: touch down, 22 drop-out
  if (c.x * d <= -FIELD.tryX) {
    eng.whistle();
    eng.say('Touched down', 'info', '22m drop-out');
    eng.stoppage(() => eng.setupKickoff(c.side, -d * 28));
    return;
  }
  // Touch
  if (Math.abs(c.z) > FIELD.halfW) {
    eng.whistle();
    eng.say('Into touch', 'info', 'Lineout');
    const x = c.x;
    const sign = Math.sign(c.z);
    eng.stoppage(() => eng.setupLineout(x, sign, other(c.side)));
    return;
  }
  // Line break commentary
  const defAhead = eng.teams[other(c.side)].some((o) => o.state === 'free' && (o.x - c.x) * d > -0.5 && (o.x - c.x) * d < 12 && Math.abs(o.z - c.z) < 9);
  if (!defAhead) {
    if (eng.lineBreakFrom === null) eng.lineBreakFrom = c.x;
    else if (eng.lineBreakFrom !== 1e9 && Math.abs(c.x - eng.lineBreakFrom) > 8) {
      eng.say(line('lineBreak'), 'good');
      eng.ms.breaks[c.side]++;
      eng.ps(c).breaks++;
      if (c.side === 0) eng.pop('LINE BREAK!', 'good');
      eng.lineBreakFrom = 1e9;
    }
  } else if (eng.lineBreakFrom !== 1e9) eng.lineBreakFrom = null;

  if (c.side === 0 && c === eng.controlled && eng.atBaseT >= 0 && !eng.simBot) {
    eng.atBaseT += dt;
    if (Math.hypot(eng.input.moveX, eng.input.moveY) > 0.5) eng.atBaseT = -1; // sniping: the user runs it
    else eng.useItCheck(c);
  }
  if (c.side === 1 || c !== eng.controlled || eng.simBot) eng.cpuCarrier(dt, c);
}

export function tryFend(eng: MatchEngine, c: P, d: P) {
  let chance = clamp(0.35 + (c.r.strength - d.r.strength) / 90 + (c.side === 0 ? eng.userAssist() : -eng.userAssist()), 0.1, 0.85);
  // fends that are spammed stop working
  if (c.side === 0) chance *= Brain.spamFactor(eng, 'fend');
  if (rand.chance(chance)) {
    d.state = 'down';
    d.timer = 1.1;
    d.vx = (d.x - c.x) * 2;
    d.vz = (d.z - c.z) * 2;
    eng.say('Big hand-off!', c.side === 0 ? 'good' : 'bad');
    audio.thud(0.6);
  }
}

export function userAssist(eng: MatchEngine) {
  if (eng.cfg.live) return 0;
  return eng.dc.userAssist;
}

// ---------------------------------------------------------------- tackles
/** the tackle being made is a dive (read by shapeTackle) */
let curDive = false;
/** the tackle type chosen when he committed (kept through contact so the motion doesn't restart) */
let curTk: AnimName | null = null;
export function attemptTackle(eng: MatchEngine, t: P, c: P, dive: boolean) {
  if (eng.offload || c.state !== 'free') return;
  curDive = dive;
  t.tackleCD = 0.5;
  // (a committed tackler is already in his tackle motion: don't restart it)
  const inMotion = !!t.av.busy && (t.av.busy.startsWith('tackle') || t.av.busy === 'ankleTap' || t.av.busy === 'dive');
  if (!dive && !inMotion) t.fx = 'tackle';
  // Update Day: on-fire sidesteps and spin moves can't be tackled; a Brick Wall always is
  if (Fun.unstoppable(eng, c) && !Fun.forceTackle(eng, t)) {
    t.state = 'down';
    t.timer = 1.1;
    t.tackleCD = 1.6;
    eng.pop(Fun.onFire(eng, c.side) ? 'UNSTOPPABLE!' : 'SPUN OUT!', c.side === 0 ? 'good' : 'bad');
    return;
  }
  if (Fun.forceTackle(eng, t)) return eng.tackleMade(t, c);
  const evasion = c.r.strength * 0.45 + c.r.pace * 0.3 + c.r.handling * 0.25;
  let p = CFG.balance.tackleBase + (t.r.tackling - evasion) / 110;
  // Fresh legs win contests: a tired carrier is easier to bring down, a tired tackler misses more.
  p += (1 - c.stamina) * 0.12 - (1 - t.stamina) * 0.1 * (t.side === 0 ? eng.dc.fatigue : 1);
  // your tackle timing (TACKLE press): + timed, - early
  if (t.side === 0) p += eng.tackleMod;
  // smother: near their own line the CPU wraps up ball and man
  if (t.side === 1 && !eng.cfg.live && FIELD.tryX - c.x * dirOf(c.side) < 6) p += 0.12 * eng.dc.decision;
  // Gang tackle: a second defender arriving makes it stick.
  if (eng.teams[t.side].some((o) => o !== t && o.state === 'free' && dist(o.x, o.z, c.x, c.z) < 2.2)) p += 0.1;
  if (dive) p += 0.08;
  // a carrier driving for the line from close range is hard to stop
  if (FIELD.tryX - c.x * dirOf(c.side) < 5) p -= CFG.balance.lineDrive;
  // from behind (an ankle tap) is harder
  if ((c.x - t.x) * dirOf(c.side) > 0.4 && Math.hypot(c.vx, c.vz) > 5) p -= 0.15;
  if (c.handoffT > 0) p -= 0.12 + (c.r.strength - t.r.strength) / 200;
  if (c.sidestepT > 0) {
    // a step needs space to work, and loses its bite when it's the only trick you've got
    const room = c.side === 0 ? clamp((c.stepGap ?? 3) / 2.5, 0.35, 1) * Brain.spamFactor(eng, 'step') : 1;
    p -= 0.2 * (c.r.pace / 90) * room;
  }
  // the built-in edge your tacklers had (and the CPU's handicap) shrinks as the level goes up
  p += eng.cfg.live ? 0 : t.side === 0 ? eng.userAssist() + eng.dc.userTackleEdge : -eng.userAssist() - eng.dc.cpuTackleEdge;
  // Sprinting carriers are harder to bring down.
  const human = c.side === 0 || (eng.cfg.live && c === eng.remote?.p) || (c.side === 1 && !eng.cfg.live && eng.dc.cpuSprint >= 0.85);
  if (human && Math.hypot(c.vx, c.vz) > 6.2) p -= 0.08;
  // Automatic fend: strong carriers driving through contact can bump tacklers off.
  if (c.side === 0 && c === eng.controlled && Math.hypot(eng.input.moveX, eng.input.moveY) > 0.5) p -= Math.max(0, (c.r.strength - t.r.strength) / 160);
  if (eng.remote && c === eng.remote.p && Math.hypot(eng.remote.inp.mx, eng.remote.inp.mz) > 0.5) p -= Math.max(0, (c.r.strength - t.r.strength) / 160);
  p = clamp(p, 0.15, 0.95);
  // dev captures: force the outcome (scripts/tackle-frames.cjs)
  const dev = import.meta.env.DEV ? (eng as unknown as { devTackle?: 'make' | 'break' | 'big' }).devTackle : undefined;
  if (dev ? dev !== 'break' : rand.chance(p)) {
    eng.tackleMade(t, c);
  } else {
    t.state = 'down';
    t.timer = dive ? 1.4 : 1.1;
    t.tackleCD = 1.6;
    // a hand on him that slips off: the tackler carries on past and down, the carrier checks his stride
    t.wrap = { o: c, t: 0, T: 0.22 };
    t.vx *= 0.5;
    t.vz *= 0.5;
    c.vx *= CFG.balance.brokenKeep;
    c.vz *= CFG.balance.brokenKeep;
    // the carrier rides it: a fend if they had their arm out, otherwise a stumble through the contact
    if (!c.av.busy) c.fx = c.handoffT > 0 ? 'handoff' : 'stumble';
    if (c.handoffT > 0) {
      // the fend: a straight arm into the chest shoves him off backwards and down
      let ax = t.x - c.x;
      let az = t.z - c.z;
      const ad = Math.hypot(ax, az) || 1;
      ax /= ad;
      az /= ad;
      t.wrap = undefined;
      t.fx = 'hitBack';
      t.heading = t.face = Math.atan2(-az, -ax);
      t.vx = ax * CFG.contact.fendShove;
      t.vz = az * CFG.contact.fendShove;
      c.vx /= CFG.balance.brokenKeep / 0.95;
      c.vz /= CFG.balance.brokenKeep / 0.95;
      audio.thud(0.45);
      if (c.side === 0 || t.side === 0) eng.pop('HAND OFF!', c.side === 0 ? 'good' : 'bad');
    }
    if (rand.chance(0.6)) eng.say(line('brokenTackle'), c.side === 0 ? 'good' : 'bad');
    eng.ms.missed[t.side]++;
    if (c.side === 0 && c.handoffT <= 0) eng.pop('BROKEN TACKLE!', 'good');
  }
}

/** Centre-to-centre distance when the tackler's shoulder meets the carrier (ankle taps reach the boots). */
function gapFor(tk: AnimName) {
  return tk === 'ankleTap' ? 1.05 : tk === 'dive' ? 0.8 : 0.55;
}
/** Seconds into each tackle clip where the shoulder lands (the clip starts that long before contact). */
const CONTACT_AT: Partial<Record<AnimName, number>> = { tackleFront: 0.26, tackleSide: 0.16, tackleBehind: 0.16, ankleTap: 0.14, dive: 0.18 };

/** The tackle type from where the tackler comes in: front-on, side, from behind (ankle tap). */
function classify(t: P, c: P, dive: boolean) {
  let ux = c.x - t.x;
  let uz = c.z - t.z;
  const d = Math.hypot(ux, uz) || 1;
  ux /= d;
  uz /= d;
  const along = ux * Math.cos(c.heading) + uz * Math.sin(c.heading); // +1: from behind, -1: head on
  const lat = ux * Math.sin(c.heading) - uz * Math.cos(c.heading); // > 0: tackler came from the carrier's right
  const tSpeed = Math.hypot(t.vx, t.vz);
  const tk: AnimName = along > 0.45 ? (dive || tSpeed < 4 ? 'ankleTap' : 'tackleBehind') : dive ? 'dive' : along < -0.45 ? 'tackleFront' : 'tackleSide';
  return { tk, ux, uz, along, lat, d };
}

/**
 * Start a tackle. The tackler commits to the hit: his tackle motion starts now and for the last
 * moments (up to 0.3 s) he is steered so his shoulder lands on the carrier's waist; the tackle is
 * decided at contact (attemptTackle), not from a metre away.
 */
export function startTackle(eng: MatchEngine, t: P, c: P, dive: boolean, mod = 0) {
  if (t.commit || eng.offload || c.state !== 'free' || t.state !== 'free') return;
  t.tackleCD = 0.6;
  const k = classify(t, c, dive);
  const gap = gapFor(k.tk);
  // relative closing speed along the line between them (at least a quick lunge)
  const close = Math.max(6.5, (t.vx - c.vx) * k.ux + (t.vz - c.vz) * k.uz);
  const left = clamp((k.d - gap) / close, 0, dive ? 0.4 : 0.3);
  if (left < 0.04) {
    eng.tackleMod = mod;
    attemptTackle(eng, t, c, dive);
    eng.tackleMod = 0;
    return;
  }
  t.commit = { c, left, dive, mod, tk: k.tk };
  t.diveT = 0;
  // the clip starts so its contact frame lands on the contact
  t.fx = k.tk;
  t.fxFrom = Math.max(0, (CONTACT_AT[k.tk] ?? 0.15) - left);
}

/** One step of a committed tackle; true while it owns the tackler's movement. */
export function tickCommit(eng: MatchEngine, t: P, dt: number): boolean {
  const k = t.commit!;
  const c = k.c;
  if (eng.ball.carrier !== c || c.state !== 'free' || eng.phase !== 'play' || eng.offload || t.state !== 'free') {
    // the ball's gone (pass, offload) or play stopped: a dive carries on to the ground, a hit pulls out
    t.commit = undefined;
    if (k.dive && t.state === 'free') {
      t.state = 'down';
      t.timer = 0.9;
    }
    return false;
  }
  k.left -= dt;
  const tau = Math.max(0, k.left);
  // where the carrier will be at contact
  const px = c.x + c.vx * tau;
  const pz = c.z + c.vz * tau;
  const lat0 = classify(t, c, k.dive).lat;
  let ux = px - t.x;
  let uz = pz - t.z;
  const du = Math.hypot(ux, uz) || 1;
  ux /= du;
  uz /= du;
  // head to one side, shoulder on the hips: aim a touch off-centre on the side he came from
  const sh = (lat0 >= 0 ? 1 : -1) * 0.14;
  const gap = gapFor(k.tk);
  const gx = px - ux * gap - uz * sh;
  const gz = pz - uz * gap + ux * sh;
  const dx = gx - t.x;
  const dz = gz - t.z;
  const need = Math.hypot(dx, dz);
  const v = Math.min(k.dive ? 10.5 : 9.5, need / Math.max(tau, dt));
  if (need > 1e-4) {
    // smooth steer: the velocity turns onto the line rather than snapping
    const s = Math.min(1, dt * 22);
    t.vx += ((dx / need) * v - t.vx) * s;
    t.vz += ((dz / need) * v - t.vz) * s;
  }
  t.x += t.vx * dt;
  t.z += t.vz * dt;
  t.heading = Math.atan2(uz, ux);
  const g = dist(t.x, t.z, c.x, c.z);
  if (g <= gap + 0.05 || k.left <= 0) {
    t.commit = undefined;
    if (g > gap + 0.75) {
      // he's lunged at air: the carrier got away from him
      t.state = 'down';
      t.timer = 1.0;
      t.tackleCD = 1.6;
      eng.ms.missed[t.side]++;
      return true;
    }
    eng.tackleMod = k.mod;
    curTk = k.tk;
    attemptTackle(eng, t, c, k.dive);
    curTk = null;
    eng.tackleMod = 0;
  }
  return true;
}

/**
 * How the tackle looks once the shoulder lands: the type comes from where the tackler hits,
 * the tackler stays locked on at his shoulder-to-hips gap with both arms round the thighs, and
 * the two go down together in the direction of the hit (driven back on a dominant tackle,
 * twisted sideways from the side, carried on forwards from behind).
 */
export type TackleKind = 'front' | 'side' | 'behind' | 'ankle' | 'smother' | 'chop' | 'dominant';

function shapeTackle(eng: MatchEngine, t: P, c: P, big: boolean) {
  const cls = classify(t, c, curDive || t.diveT > 0 || t.av.busy === 'dive');
  const { ux, uz, lat } = cls;
  let tk = curTk ?? cls.tk;
  // the hit's angle follows the committed type (front-on stays front-on through the last steer)
  const along = tk === 'tackleFront' ? Math.min(cls.along, -0.5) : tk === 'tackleSide' ? clamp(cls.along, -0.44, 0.44) : cls.along;
  // dominant: the tackler wins the collision and drives him back
  const dominant = big || rand.chance(clamp(0.35 + (t.r.tackling + t.r.strength - 2 * c.r.strength) / 160, 0.15, 0.7));
  let ck: AnimName;
  let kind: TackleKind = tk === 'ankleTap' ? 'ankle' : along > 0.45 ? 'behind' : along < -0.45 ? 'front' : 'side';
  let vx: number;
  let vz: number;
  const cs = Math.hypot(c.vx, c.vz);
  if (along > 0.45) {
    // from behind: he's tripped up and falls forwards, the tackler goes with him
    ck = 'hitFwd';
    vx = c.vx * 0.45;
    vz = c.vz * 0.45;
  } else if (along < -0.45 && eng.time - (c.gotBallT ?? -9) < CFG.contact.smotherWindow) {
    // smother: he's hit as the ball arrives, arms wrapped round ball and man, held up on his feet
    kind = 'smother';
    ck = 'hitBack';
    vx = ux * 1.4;
    vz = uz * 1.4;
  } else if (along < -0.45 && !dominant && rand.chance(CFG.contact.chopChance * (t.r.tackling / 80))) {
    // chop: low round the legs, the carrier topples forwards over the tackler
    kind = 'chop';
    ck = 'hitFwd';
    vx = c.vx * 0.3;
    vz = c.vz * 0.3;
  } else if (along < -0.45 && dominant) {
    kind = 'dominant';
    // front-on and dominant: knocked backwards
    ck = 'hitBack';
    const drive = big ? 4.6 : 2.4;
    vx = ux * drive;
    vz = uz * drive;
  } else {
    // side-on, or a passive front-on tackle: twisted round and down sideways
    ck = lat > 0 ? 'hitSideL' : 'hitSideR';
    const k = along < -0.45 ? 0.15 : 0.35;
    vx = ux * (dominant ? 2.2 : 1.3) + c.vx * k;
    vz = uz * (dominant ? 2.2 : 1.3) + c.vz * k;
  }
  void cs;
  if (big) kind = 'dominant';
  eng.lastTackle = kind;
  if (kind === 'smother') tk = 'smother';
  if (t.av.busy !== tk) t.fx = tk;
  else t.fx = null;
  c.fx = ck;
  // residual alignment (render-only, eases out): the steer has already brought him to the hips
  const gap = gapFor(tk);
  const sh = (lat >= 0 ? 1 : -1) * 0.14;
  const nx = c.x - ux * gap - uz * sh;
  const nz = c.z - uz * gap + ux * sh;
  t.visDx = (t.visDx ?? 0) + (t.x - nx);
  t.visDz = (t.visDz ?? 0) + (t.z - nz);
  t.x = nx;
  t.z = nz;
  t.heading = t.face = Math.atan2(uz, ux);
  // the carrier turns into the hit as it lands (render eases the turn)
  if (ck === 'hitBack') c.heading = Math.atan2(-uz, -ux);
  // both go down together: same momentum, the tackler locked on at his offset
  c.vx = t.vx = vx;
  c.vz = t.vz = vz;
  t.bind = { o: c, ox: t.x - c.x, oz: t.z - c.z, t: 0, T: 0.75 };
  if (tk !== 'ankleTap') t.wrap = { o: c, t: 0, T: 0.95 };
  // gang tackle: a second defender right there lunges in on the ball carrier too
  const mate = eng.teams[t.side].find((o) => o !== t && o.state === 'free' && !o.commit && dist(o.x, o.z, c.x, c.z) < 2.4);
  if (mate && eng.cfg.drill !== 'tackling') {
    // he comes in from his own side of the carrier, round from the first tackler
    let mx = c.x - mate.x;
    let mz = c.z - mate.z;
    const md = Math.hypot(mx, mz) || 1;
    mx /= md;
    mz /= md;
    // keep clear of the first tackler: at least ~70 degrees round from him
    if (mx * ux + mz * uz > 0.35) {
      const s = mx * uz - mz * ux >= 0 ? 1 : -1;
      mx = ux * 0.35 + uz * s * 0.94;
      mz = uz * 0.35 - ux * s * 0.94;
    }
    mate.fx = 'tackleSide';
    // a double tackle: both tacklers get one on the stats sheet
    eng.ms.tackles[mate.side]++;
    eng.ps(mate).tackles++;
    mate.state = 'down';
    mate.timer = 1.0;
    mate.heading = mate.face = Math.atan2(mz, mx);
    mate.vx = vx;
    mate.vz = vz;
    // he lunges from where he is onto the hips (no teleport): the bind pulls him in over ~0.15 s
    mate.bind = { o: c, ox: -mx * 0.6, oz: -mz * 0.6, t: 0, T: 0.75 };
    mate.wrap = { o: c, t: 0, T: 0.85 };
  }
}

const TACKLE_LABEL: Partial<Record<TackleKind, string>> = { smother: 'SMOTHERED!', chop: 'CHOP TACKLE', dominant: 'DOMINANT TACKLE', ankle: 'ANKLE TAP!' };

export function tackleMade(eng: MatchEngine, t: P, c: P) {
  const speed = Math.hypot(t.vx, t.vz) + Math.hypot(c.vx, c.vz);
  const devBig = import.meta.env.DEV && (eng as unknown as { devTackle?: string }).devTackle;
  // big hits are rare: a top tackler arriving at real pace (closing speed), sometimes
  const B = CFG.contact;
  const closing = Math.max(0, (t.vx - c.vx) * Math.sign(c.x - t.x || 1)) + Math.hypot(t.vx, t.vz) * 0.4;
  const big0 = devBig ? devBig === 'big' : t.r.tackling > B.bigHitRating && speed > B.bigHitSpeed && rand.chance(B.bigHitChance * (1 + Math.max(0, closing - 6) * 0.15));
  const mega = Fun.isMegaHit(eng, t, big0);
  const big = big0 || mega;
  if (t.side === 0) eng.stats.tackles++;
  eng.ms.tackles[t.side]++;
  eng.ps(t).tackles++;
  audio.thud(big ? 1 : 0.7);
  if (t.side === 0 || c.side === 0) haptic(big ? 'bighit' : 'tackle');
  if (big) {
    eng.say(line('bigHit'), t.side === 0 ? 'good' : 'bad');
    eng.pop('BIG HIT!', 'big');
    eng.hitStopT = 0.06;
    // the best hits get a quick slow-mo replay (skippable); play resumes from the ruck after it
    if (!eng.cfg.drill && (t.side === 0 || c.side === 0) && eng.time - eng.lastHitReplay > CFG.replays.hitGap && eng.time - eng.lastReplayT > CFG.replays.minGap && rand.chance(CFG.replays.hitChance)) {
      eng.lastReplayT = eng.time;
      eng.lastHitReplay = eng.time;
      const clip = eng.history.slice(-60);
      eng.after(0.5, () => {
        if (!eng.replay && (eng.phase === 'ruck' || eng.phase === 'play')) eng.startReplay(clip, () => {});
      });
    }
  }
  shapeTackle(eng, t, c, big);
  // contact takes it out of you
  const drain = CFG.stamina.contactDrain * (big ? 1.8 : 1);
  c.stamina = clamp(c.stamina - drain, 0, 1);
  t.stamina = clamp(t.stamina - drain * 0.8, 0, 1);
  Subs.maybeInjury(eng, t, c, big);
  Atmos.shout(eng, t, rand.pick(['Held!', 'Got him!', 'Held! Held!']), 0.45);
  curDive = false;
  if (big) eng.camShake = Math.max(eng.camShake, mega ? 1 : 0.7);
  c.state = 'down';
  c.timer = 1.5; // tackled players are back on their feet after 1.5s
  eng.particles.dust(c.x, c.z, big ? 0.6 : 0.3);
  // grass kicked up where they land (a big puff on the big ones)
  eng.particles.puff(c.x, 0.15, c.z, 0.33, 0.55, 0.22, big ? 22 : 8, big ? 3 : 1.8, big ? 0.5 : 0.35);
  if (mega) Fun.megaHit(eng, t, c);
  else if (eng.cfg.snow) eng.particles.puff(c.x, 0.3, c.z, 1, 1, 1, 18, 2.5, 0.35);
  t.state = 'down';
  t.timer = 1.2;
  eng.lineBreakFrom = null;
  eng.setPlay = null;

  if (eng.cfg.drill === 'tackling') {
    eng.drillScore++;
    eng.say('Tackle made!', 'good');
    eng.after(1.2, () => eng.drillNext());
    eng.phase = 'dead';
    return;
  }
  if (eng.cfg.drill === 'passing') {
    eng.after(1, () => eng.drillNext());
    eng.phase = 'dead';
    return;
  }

  // Tackled just short: he reaches out and places it over the line (legal if done at once).
  const toLine = FIELD.tryX - c.x * dirOf(c.side);
  if (!eng.cfg.drill && toLine > 0 && toLine < CFG.balance.reachTry && Math.abs(c.z) < FIELD.halfW - 1 && rand.chance(CFG.balance.reachTryChance)) {
    eng.giveBall(c);
    if (!eng.simBot) eng.pop('REACHES OUT!', c.side === 0 ? 'good' : 'bad');
    eng.scoreTry(c);
    return;
  }
  const kind = eng.lastTackle;
  if (!big && (t.side === 0 || c.side === 0) && TACKLE_LABEL[kind] && rand.chance(CFG.contact.labelChance)) eng.pop(TACKLE_LABEL[kind]!, t.side === 0 ? 'good' : 'bad');
  // a smother wraps the ball up too: no offload out of it
  const smothered = kind === 'smother';
  // The user's carrier gets a split-second, in slow motion, to offload in the tackle.
  if (c.side === 0 && c === eng.controlled && !eng.cfg.drill && !smothered) {
    eng.offload = { c, t, left: 0.55 };
    eng.timeScale = 0.35;
    eng.emit({ type: 'hud', hud: eng.hud() });
    return;
  }
  // CPU offloads in contact when a runner is right there (more when chasing the game late).
  if (c.side === 1 && !eng.remote && !eng.cfg.live) {
    const tgt = Brain.offloadTarget(eng, c);
    const { lead, late } = Brain.scoreState(eng, 1);
    const k = eng.dc.offload * eng.style[c.side].offload * (c.r.handling / 82) * (late && lead < 0 ? 1.5 : 1) * (big ? 0.4 : 1);
    if (tgt && !smothered && rand.chance(k)) {
      eng.pop('OFFLOAD!', 'bad');
      if (eng.doPass(c, false, Brain.passHint(eng, tgt.z - c.z), false, tgt)) return;
    }
  }
  eng.afterContact(t, c);
}

/** The offload window ran out or was used. */
export function tickOffload(eng: MatchEngine, dt: number) {
  const o = eng.offload;
  if (!o) return;
  o.left -= dt / Math.max(0.05, eng.timeScale);
  if (o.left <= 0) {
    eng.offload = null;
    eng.timeScale = 1;
    eng.emit({ type: 'hud', hud: eng.hud() });
    if (eng.ball.carrier === o.c) eng.afterContact(o.t, o.c);
  }
}

export function tryOffload(eng: MatchEngine, dir: -1 | 0 | 1) {
  const o = eng.offload!;
  eng.offload = null;
  eng.timeScale = 1;
  const c = o.c;
  const chance = clamp(0.72 + (c.r.handling - 70) / 90 + (c.r.strength - o.t.r.tackling) / 220 + eng.userAssist(), 0.45, 0.94);
  if (!rand.chance(chance)) {
    if (rand.chance(0.3)) {
      eng.pop('KNOCK-ON', 'bad');
      eng.knockOn(c);
    } else {
      eng.say('Offload not on', 'info', 'Ball to ground');
      eng.afterContact(o.t, c);
    }
    return;
  }
  if (eng.doPass(c, false, dir)) {
    eng.pop('OFFLOAD!', 'good');
    haptic('tackle');
  } else eng.afterContact(o.t, c);
}

export function afterContact(eng: MatchEngine, t: P, c: P) {
  // HOLD TACKLE: the user's tackler tries to hold the carrier up and win the ball.
  // Holding TACKLE on a big forward: a strong tackler can stay up and rip the ball (play goes on).
  if (t.side === 0 && t === eng.controlled && eng.input.tackleHold && !eng.cfg.drill && c.num <= 8) {
    const chance = clamp(0.1 + (t.r.strength - c.r.strength) / 160 + eng.userAssist(), 0.04, 0.3);
    if (rand.chance(chance)) {
      eng.pop('TURNOVER!', 'good');
      eng.say('Ripped in the tackle!', 'good');
      eng.ms.turnovers[0]++;
      t.state = 'free';
      eng.giveBall(t);
      eng.phase = 'play';
      eng.assignSlots();
      return;
    }
  }
  // High tackle (more likely when the carrier is ducking out of a step)
  // (yours: more on harder levels, and lunging in early makes it likelier)
  const disc = eng.cfg.live ? 1 : t.side === 0 ? eng.dc.userDiscipline * (eng.tackleMod < 0 ? 2 : 1) : eng.dc.cpuIndiscipline;
  if (rand.chance(0.03 * eng.strict() * (c.sidestepT > 0 ? 3 : 1) * disc)) {
    eng.whistle();
    eng.ref('High tackle!', 'penalty');
    eng.say('High tackle!', t.side === 0 ? 'bad' : 'good', `Penalty ${eng.teamShort(c.side)}`);
    const x = c.x;
    const z = c.z;
    // how bad was it? most are a penalty, some a yellow, a few (a big, high hit) a red
    const R = CFG.referee;
    const roll = rand.next();
    const card = eng.cfg.rules === 'arcade' || eng.cfg.drill ? null : roll < R.highRed * (eng.lastTackle === 'dominant' ? 2 : 1) ? 'red' : roll < R.highYellow ? 'yellow' : null;
    if (card) {
      eng.phase = 'dead';
      Rules.foulPlayReview(eng, t, card, () => eng.stoppage(() => eng.awardPenalty(c.side, x, z)));
      return;
    }
    eng.stoppage(() => eng.awardPenalty(c.side, x, z));
    return;
  }
  // Knock-on in contact
  if (rand.chance(0.015 * (1.4 - c.r.handling / 100) * (eng.cfg.weather === 'rain' ? 1.8 : 1) * (1 + (1 - c.stamina) * CFG.stamina.tiredKnockOn))) {
    eng.knockOn(c);
    return;
  }
  // Held up by big forwards -> maul (a smother keeps him on his feet far more often)
  if ((c.num <= 8 && c.r.strength > 78 && rand.chance(0.05)) || (eng.lastTackle === 'smother' && rand.chance(CFG.contact.smotherMaul))) {
    if (eng.lastTackle === 'smother') eng.say('Held up, maul!', c.side === 0 ? 'bad' : 'good');
    c.state = 'free';
    t.state = 'free';
    eng.startMaul(c.x, c.z, c.side, c);
    return;
  }
  eng.startRuck(c, t);
}

/** Your carrier crossing with a CPU defender wrapped round him can be held up (5m scrum). */
function heldUp(eng: MatchEngine, c: P): boolean {
  if (c.heldTried) return false;
  c.heldTried = true;
  const on = eng.teams[1].some((o) => o.state === 'free' && dist(o.x, o.z, c.x, c.z) < 1.4);
  if (!on || !rand.chance(0.3 * eng.dc.decision)) return false;
  const d = dirOf(c.side);
  const z = clamp(c.z, -25, 25);
  eng.whistle();
  eng.pop('HELD UP!', 'bad');
  eng.say('Held up over the line!', 'bad', '5m scrum');
  eng.ball.carrier = null;
  eng.ball.state = 'dead';
  eng.phase = 'dead';
  eng.stoppage(() => eng.setupScrum(d * (FIELD.tryX - 5), z, 0));
  return true;
}
