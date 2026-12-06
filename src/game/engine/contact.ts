import type { AnimName } from '../view/assets';
/** Contact: the ball carrier, fends, tackles, offloads and what happens after a hit. */
import * as Fun from './fun';
import type { MatchEngine } from '../engine';
import { audio } from '../../util/audio';
import { haptic } from '../../util/haptics';
import { clamp, rand } from '../../util/rng';
import { CFG } from '../gameConfig';
import * as Brain from './brain';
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
export function attemptTackle(eng: MatchEngine, t: P, c: P, dive: boolean) {
  if (eng.offload || c.state !== 'free') return;
  t.tackleCD = 0.5;
  if (!dive) t.fx = 'tackle';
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
  let p = 0.62 + (t.r.tackling - evasion) / 110;
  // Fresh legs win contests: a tired carrier is easier to bring down, a tired tackler misses more.
  p += (1 - c.stamina) * 0.12 - (1 - t.stamina) * 0.1 * (t.side === 0 ? eng.dc.fatigue : 1);
  // your tackle timing (TACKLE press): + timed, - early
  if (t.side === 0) p += eng.tackleMod;
  // smother: near their own line the CPU wraps up ball and man
  if (t.side === 1 && !eng.cfg.live && FIELD.tryX - c.x * dirOf(c.side) < 6) p += 0.12 * eng.dc.decision;
  // Gang tackle: a second defender arriving makes it stick.
  if (eng.teams[t.side].some((o) => o !== t && o.state === 'free' && dist(o.x, o.z, c.x, c.z) < 2.2)) p += 0.1;
  if (dive) p += 0.08;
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
  if (rand.chance(p)) {
    eng.tackleMade(t, c);
  } else {
    t.state = 'down';
    t.timer = dive ? 1.4 : 1.1;
    t.tackleCD = 1.6;
    // the carrier rides it: a fend if they had their arm out, otherwise a stumble through the contact
    if (!c.av.busy) c.fx = c.handoffT > 0 ? 'handoff' : 'stumble';
    if (rand.chance(0.6)) eng.say(line('brokenTackle'), c.side === 0 ? 'good' : 'bad');
    eng.ms.missed[t.side]++;
    if (c.side === 0) eng.pop('BROKEN TACKLE!', 'good');
  }
}

/**
 * How the tackle looks: the type comes from where the tackler hits (front-on, side, from behind,
 * ankle tap), both bodies are lined up at the contact point (shoulder on the hips) and they go
 * down together in matching directions. A second defender close by joins in (gang tackle).
 */
function shapeTackle(eng: MatchEngine, t: P, c: P, big: boolean) {
  let ux = c.x - t.x;
  let uz = c.z - t.z;
  const d = Math.hypot(ux, uz) || 1;
  ux /= d;
  uz /= d;
  const fx = Math.cos(c.heading);
  const fz = Math.sin(c.heading);
  const along = ux * fx + uz * fz; // +1: hit from behind, -1: head on
  const lat = ux * Math.sin(c.heading) - uz * Math.cos(c.heading); // > 0: tackler came from the carrier's right
  const diving = t.diveT > 0 || t.av.busy === 'dive';
  const tSpeed = Math.hypot(t.vx, t.vz);
  let tk: AnimName;
  let ck: AnimName;
  if (along > 0.45) {
    tk = diving || tSpeed < 4 ? 'ankleTap' : 'tackleBehind';
    ck = 'hitFwd';
  } else if (along < -0.45) {
    tk = diving ? 'dive' : 'tackleFront';
    ck = big || rand.chance(0.5) ? 'hitBack' : 'hitFwd';
  } else {
    tk = diving ? 'dive' : 'tackleSide';
    ck = lat > 0 ? 'hitSideL' : 'hitSideR';
  }
  t.fx = tk;
  c.fx = ck;
  // line the bodies up: tackler's shoulder on the carrier's hips (ankle taps reach the boots)
  const gap = tk === 'ankleTap' ? 1.2 : tk === 'dive' ? 0.9 : 0.55;
  const nx = c.x - ux * gap;
  const nz = c.z - uz * gap;
  t.visDx = (t.visDx ?? 0) + (t.x - nx);
  t.visDz = (t.visDz ?? 0) + (t.z - nz);
  t.x = nx;
  t.z = nz;
  t.heading = t.face = Math.atan2(uz, ux);
  t.vx = ux * 1.5;
  t.vz = uz * 1.5;
  // gang tackle: a second defender right there goes in on the ball carrier too
  const mate = eng.teams[t.side].find((o) => o !== t && o.state === 'free' && dist(o.x, o.z, c.x, c.z) < 2.4);
  if (mate && eng.cfg.drill !== 'tackling') {
    const mx = c.x - mate.x;
    const mz = c.z - mate.z;
    const md = Math.hypot(mx, mz) || 1;
    mate.fx = 'tackleSide';
    mate.state = 'down';
    mate.timer = 1.0;
    mate.heading = mate.face = Math.atan2(mz, mx);
    mate.visDx = mate.x - (c.x - (mx / md) * 0.6);
    mate.visDz = mate.z - (c.z - (mz / md) * 0.6);
    mate.x -= mate.visDx;
    mate.z -= mate.visDz;
  }
}

export function tackleMade(eng: MatchEngine, t: P, c: P) {
  const speed = Math.hypot(t.vx, t.vz) + Math.hypot(c.vx, c.vz);
  const big0 = t.r.tackling > 78 && (speed > 9 || rand.chance(0.2));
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
  if (big) eng.camShake = Math.max(eng.camShake, mega ? 1 : 0.7);
  c.state = 'down';
  c.timer = 1.5; // tackled players are back on their feet after 1.5s
  eng.particles.dust(c.x, c.z, big ? 0.6 : 0.3);
  c.vx *= 0.3;
  c.vz *= 0.3;
  // Dominant tackle: the carrier is driven back about a metre towards their own line.
  if (big) c.vx = -dirOf(c.side) * 6;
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

  // The user's carrier gets a split-second, in slow motion, to offload in the tackle.
  if (c.side === 0 && c === eng.controlled && !eng.cfg.drill) {
    eng.offload = { c, t, left: 0.55 };
    eng.timeScale = 0.35;
    eng.emit({ type: 'hud', hud: eng.hud() });
    return;
  }
  // CPU offloads in contact when a runner is right there (more when chasing the game late).
  if (c.side === 1 && !eng.remote && !eng.cfg.live) {
    const tgt = Brain.offloadTarget(eng, c);
    const { lead, late } = Brain.scoreState(eng, 1);
    const k = eng.dc.offload * (c.r.handling / 82) * (late && lead < 0 ? 1.5 : 1) * (big ? 0.4 : 1);
    if (tgt && rand.chance(k)) {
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
    eng.say('High tackle!', t.side === 0 ? 'bad' : 'good', `Penalty ${eng.teamShort(c.side)}`);
    const x = c.x;
    const z = c.z;
    eng.stoppage(() => eng.awardPenalty(c.side, x, z));
    return;
  }
  // Knock-on in contact
  if (rand.chance(0.015 * (1.4 - c.r.handling / 100) * (eng.cfg.weather === 'rain' ? 1.8 : 1))) {
    eng.knockOn(c);
    return;
  }
  // Held up by big forwards -> maul
  if (c.num <= 8 && c.r.strength > 78 && rand.chance(0.05)) {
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
