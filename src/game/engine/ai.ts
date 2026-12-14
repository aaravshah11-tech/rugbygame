/** Team AI: attacking shape, defensive line, the CPU ball carrier, and moving every player. */
import * as Fun from './fun';
import type { MatchEngine } from '../engine';
import { clamp, rand } from '../../util/rng';
import { CFG } from '../gameConfig';
import { FIELD } from '../field';
import { dirOf, dist, moveStats, other } from './shared';
import type { P, Side } from './shared';
import * as Brain from './brain';
import * as Contact from './contact';

/** Average distance of a side's support players from their attacking slots. */
export function attackSpread(eng: MatchEngine, side: Side): number {
  const c = eng.ball.carrier;
  if (!c) return 0;
  let tot = 0;
  let n = 0;
  for (const p of eng.teams[side]) {
    if (p === c || p.state !== 'free' || p.num <= 8) continue;
    tot += dist(p.x, p.z, p.tx, p.tz);
    n++;
  }
  return n ? tot / n : 0;
}

// ---------------------------------------------------------------- movement
/**
 * Players on the ground at a ruck roll away before getting up: the tackler (and anyone else down
 * near the ball) log-rolls about a metre clear, away from the ball, in the last moments on the floor.
 */
function maybeRollAway(eng: MatchEngine, p: P) {
  const r = eng.ruck;
  if (!r || eng.phase !== 'ruck' || p === r.tackled || p.timer > 0.75 || p.timer < 0.3) return;
  const fx = Math.cos(p.face);
  const fz = Math.sin(p.face);
  // across the body (the roll axis is along it)
  const nx = -fz;
  const nz = fx;
  const bx = eng.ball.x;
  const bz = eng.ball.z;
  if (dist(p.x, p.z, bx, bz) > 2.4) return;
  const dir = (p.x - bx) * nx + (p.z - bz) * nz >= 0 ? 1 : -1;
  p.roll = { t: 0, T: 0.6, dir, x0: p.x, z0: p.z, nx, nz };
  p.timer = Math.max(p.timer, 0.62);
}

export function maxSpeed(eng: MatchEngine, p: P) {
  const R = CFG.run;
  let s = R.base + (p.r.pace / 100) * R.perPace;
  if (eng.ball.carrier === p) s *= R.carrierMult;
  // Tired legs: below half stamina players lose some pace.
  // (your players feel it more on harder levels: eng.dc.fatigue)
  const floor = p.side === 0 ? clamp(1 - (1 - R.tiredFloor) * eng.dc.fatigue, 0.6, 1) : R.tiredFloor;
  s *= floor + (1 - floor) * Math.min(1, p.stamina * 2);
  if ((p === eng.controlled && p.side === 0) || (eng.remote && p === eng.remote.p)) s *= R.userMult;
  // a wet, heavy pitch
  if (eng.cfg.weather === 'rain') s *= CFG.atmos.rainPace;
  return s * Fun.speedMult(eng, p);
}

export function movePlayers(eng: MatchEngine, dt: number) {
  const inp = eng.input;
  const joy = Math.hypot(inp.moveX, inp.moveY);
  const { fx, fz, rx, rz } = eng.camAxes();
  for (const p of eng.players) {
    p.tackleCD -= dt;
    p.sidestepCD -= dt;
    p.catchCD -= dt;
    p.sidestepT -= dt;
    p.handoffT -= dt;
    p.kickT -= dt;
    // committed to a tackle: steered onto the carrier's hips until contact
    if (p.commit && Contact.tickCommit(eng, p, dt)) continue;
    if (p.getupT) p.getupT = Math.max(0, p.getupT - dt);
    if (p.diveT > 0) {
      p.diveT -= dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vx *= 1 - dt * 3;
      p.vz *= 1 - dt * 3;
      continue;
    }
    if (p.state === 'off') continue;
    if (p.state === 'down') {
      p.timer -= dt;
      p.vx *= 1 - dt * 5;
      p.vz *= 1 - dt * 5;
      const b = p.bind;
      if (b) {
        // going down together: locked on to the other body (a gang tackler lunges in first)
        b.t += dt;
        const k = Math.min(1, dt * 16);
        p.x += (b.o.x + b.ox - p.x) * k;
        p.z += (b.o.z + b.oz - p.z) * k;
        if (b.t >= b.T) p.bind = undefined;
      } else if (p.roll) {
        // rolling away from the breakdown (log roll across the body)
        const r = p.roll;
        r.t += dt;
        const u = Math.min(1, r.t / r.T);
        const e = u * u * (3 - 2 * u);
        p.x = r.x0 + r.nx * r.dir * 0.9 * e;
        p.z = r.z0 + r.nz * r.dir * 0.9 * e;
        p.vx = p.vz = 0;
        if (u >= 1) p.roll = undefined;
      } else {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        maybeRollAway(eng, p);
      }
      if (p.timer <= 0 && !p.roll) {
        p.state = 'free';
        p.vx = p.vz = 0;
        // the get-up plays out before he runs anywhere (no popping upright into a sprint)
        p.getupT = 0.85;
        p.tackleCD = Math.max(p.tackleCD, 0.85);
      }
      continue;
    }
    if (p.getupT) {
      p.vx = p.vz = 0;
      continue;
    }
    let dvx = 0;
    let dvz = 0;
    const max = eng.maxSpeed(p);
    const carrierNow = eng.ball.carrier;
    const chasing = p === eng.controlled && p.state === 'free' && inp.tackleHold && !!carrierNow && carrierNow.side !== p.side && eng.phase === 'play' && eng.atBaseT < 0;
    const userDriven = !eng.simBot && p === eng.controlled && p.state === 'free' && (joy > 0.12 || eng.ball.carrier === p) && eng.phase !== 'placekick';
    const rem = eng.remote && p === eng.remote.p && p.state === 'free' && eng.phase !== 'placekick' ? eng.remote.inp : null;
    const rjoy = rem ? Math.hypot(rem.mx, rem.mz) : 0;
    const remChase = !!rem && rem.tackle && !!carrierNow && carrierNow.side !== p.side && eng.phase === 'play' && eng.atBaseT < 0;
    if (rem && (remChase || rjoy > 0.12 || (eng.ball.carrier === p && eng.atBaseT < 0))) {
      // live 1v1: the guest's player
      if (remChase && carrierNow) {
        const tx = carrierNow.x - p.x;
        const tz = carrierNow.z - p.z;
        const n = Math.hypot(tx, tz) || 1;
        const spd = max * (p.stamina > 0.05 ? CFG.run.sprintMult : 1);
        dvx = (tx / n) * spd;
        dvz = (tz / n) * spd;
        p.stamina = clamp(p.stamina - CFG.stamina.chaseDrain * dt, 0, 1);
      } else {
        const sprinting = rem.sprint && p.stamina > 0.05;
        const spd = max * (sprinting ? CFG.run.sprintMult : 1) * Math.min(1, rjoy * 1.15);
        if (rjoy > 0.05) {
          dvx = (rem.mx / rjoy) * spd;
          dvz = (rem.mz / rjoy) * spd;
        }
        p.stamina = clamp(p.stamina + (sprinting && rjoy > 0.1 ? -CFG.stamina.sprintDrain : CFG.stamina.userRecover) * dt, 0, 1);
      }
    } else if (chasing && carrierNow) {
      // Hold TACKLE: sprint to cut off the ball carrier.
      const lead = Math.min(0.6, dist(p.x, p.z, carrierNow.x, carrierNow.z) / 12);
      const tx = carrierNow.x + carrierNow.vx * lead - p.x;
      const tz = carrierNow.z + carrierNow.vz * lead - p.z;
      const n = Math.hypot(tx, tz) || 1;
      const spd = max * (p.stamina > 0.05 ? CFG.run.sprintMult : 1);
      dvx = (tx / n) * spd;
      dvz = (tz / n) * spd;
      p.stamina = clamp(p.stamina - CFG.stamina.chaseDrain * dt, 0, 1);
    } else if (userDriven) {
      const sprinting = (inp.sprint || inp.sprintHold) && p.stamina > 0.05;
      const spd = max * (sprinting ? CFG.run.sprintMult : 1) * Math.min(1, joy * 1.15);
      if (joy > 0.05) {
        const mx = (Fun.mirrored(eng) ? -inp.moveX : inp.moveX) / Math.max(joy, 1);
        const my = inp.moveY / Math.max(joy, 1);
        const wx = rx * mx + fx * my;
        const wz = rz * mx + fz * my;
        const n = Math.hypot(wx, wz) || 1;
        dvx = (wx / n) * spd;
        dvz = (wz / n) * spd;
      }
      p.stamina = clamp(p.stamina + (sprinting && joy > 0.1 ? -CFG.stamina.sprintDrain : CFG.stamina.userRecover) * dt, 0, 1);
    } else if (p.state === 'free' || p.state === 'bound') {
      // Ease the goal towards the AI's target so players glide into shape instead of jittering.
      const ease = Math.min(1, dt * (p.urgency >= 1 ? 9 : 3.2));
      p.gx += (p.tx - p.gx) * ease;
      p.gz += (p.tz - p.gz) * ease;
      const dx = p.gx - p.x;
      const dz = p.gz - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.15) {
        let spd = max * p.urgency * Math.min(1, d / 2.5) * (p.state === 'bound' ? (d > 1.5 ? 0.9 : 0.4) : 1);
        // test bot: a player holding sprint while carrying, like a person would
        // CPU cover defenders sprint to cut off a runner, like you holding TACKLE
        if (p.side === 1 && p.urgency >= 1 && carrierNow && carrierNow.side === 0 && !eng.remote && !eng.cfg.live && p.stamina > 0.2 && dist(p.x, p.z, carrierNow.x, carrierNow.z) < 18) {
          spd *= 1 + (CFG.run.sprintMult - 1) * eng.dc.cpuSprint;
          p.stamina = clamp(p.stamina - CFG.stamina.chaseDrain * eng.dc.cpuSprint * dt, 0, 1);
        }
        // CPU carriers find the same extra gear a person does by holding sprint (eng.dc.cpuSprint)
        if (p.side === 1 && carrierNow === p && eng.atBaseT < 0 && p.stamina > 0.25 && !eng.remote && !eng.cfg.live && eng.dc.cpuSprint > 0) {
          spd *= 1 + (CFG.run.sprintMult - 1) * eng.dc.cpuSprint;
          p.stamina = clamp(p.stamina - (CFG.stamina.sprintDrain + CFG.stamina.aiRecover) * eng.dc.cpuSprint * dt, 0, 1);
        }
        if (eng.simBot && !eng.simAi && p.side === 0 && carrierNow === p && eng.atBaseT < 0 && p.stamina > 0.25) {
          spd *= CFG.run.sprintMult;
          p.stamina = clamp(p.stamina - (CFG.stamina.sprintDrain + CFG.stamina.aiRecover) * dt, 0, 1);
        }
        dvx = (dx / d) * spd;
        dvz = (dz / d) * spd;
      }
      p.stamina = clamp(p.stamina + CFG.stamina.aiRecover * dt, 0, 1);
    }
    // Sidestep: plant the outside foot (a short check, weight going the other way), then explode
    // off it sideways and forwards.
    const stepping = p.sidestepT > 0 && eng.ball.carrier === p;
    if (stepping) {
      const S = CFG.feel;
      if (p.sidestepT > (p.stepT0 ?? 0.35) - S.stepPlant) {
        dvx *= S.stepPlantSlow;
        dvz = dvz * S.stepPlantSlow - p.sideDir * 1.2;
      } else {
        dvz += p.sideDir * S.stepBurst;
        dvx += dirOf(p.side) * 2.4;
      }
    }
    // Passing on the run: the passer keeps his line and pace through the pass and follow-through
    // (no checking stride, no sudden peel-off to a support spot).
    if ((p.passRunT ?? 0) > 0) {
      p.passRunT! -= dt;
      const cur = Math.hypot(p.vx, p.vz);
      if (cur > 0.5 && p.state === 'free') {
        const keep = Math.max(cur, Math.hypot(dvx, dvz) * 0.6);
        dvx = (p.vx / cur) * keep;
        dvz = (p.vz / cur) * keep;
      }
    }
    // Momentum: ~0.4s to reach top speed, ~0.3s to stop; sharp turns bleed speed,
    // less so for agile players (backs with pace and hands) than for big forwards.
    const { acc: accStat, agi } = moveStats(p);
    const cur = Math.hypot(p.vx, p.vz);
    const want = Math.hypot(dvx, dvz);
    let acc: number;
    if (p.state === 'bound') acc = 4;
    else {
      const slowing = want < cur - 0.2;
      const F = CFG.feel;
      const mine = p === eng.controlled && p.side === 0 && !eng.simBot;
      acc = (slowing ? F.decel : F.accel * accStat) * Fun.accMult(eng) * (mine ? F.userAccelMult : 1);
      if (cur > 2.5 && want > 0.5) {
        const cos = (p.vx * dvx + p.vz * dvz) / (cur * want);
        const turn = Math.acos(clamp(cos, -1, 1)); // 0 .. PI
        if (turn > F.turnStart) {
          const pen = clamp((turn - F.turnStart) / 2, 0, 1) * (0.55 - agi * 0.3) * (mine ? F.userTurnMult : 1);
          dvx *= 1 - pen;
          dvz *= 1 - pen;
          acc *= 0.65 + agi * 0.35;
        }
      }
    }
    if (stepping) acc = Math.max(acc, CFG.feel.stepAcc);
    p.vx += (dvx - p.vx) * Math.min(1, dt * acc);
    p.vz += (dvz - p.vz) * Math.min(1, dt * acc);
    p.x += p.vx * dt;
    p.z += p.vz * dt;
  }
  // gentle separation so players don't overlap
  const ps = eng.players;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    if (a.state === 'off' || a.state === 'down') continue;
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j];
      if (b.state === 'off' || b.state === 'down') continue;
      // a tackler closing on his man is meant to reach him
      if (a.commit?.c === b || b.commit?.c === a) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      const min = a.state === 'bound' || b.state === 'bound' ? 0.5 : 0.8;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5 * Math.min(1, dt * 14);
        const ux = dx / d;
        const uz = dz / d;
        a.x -= ux * push;
        a.z -= uz * push;
        b.x += ux * push;
        b.z += uz * push;
      }
    }
  }
  // nobody runs through a body on the ground: standing players step round it (a capsule along
  // the lying body), and two bodies on the ground don't sink into each other
  for (const q of ps) {
    if (q.state !== 'down' || q.roll) continue;
    const fx = Math.cos(q.face);
    const fz = Math.sin(q.face);
    for (const a of ps) {
      if (a === q || a.state === 'off' || a.state === 'bound' || a.commit || a.bind?.o === q || q.bind?.o === a || a.roll) continue;
      if (a.state === 'down' && a.bind) continue;
      const dx = a.x - q.x;
      const dz = a.z - q.z;
      if (dx * dx + dz * dz > 4) continue;
      const k = clamp(dx * fx + dz * fz, -0.8, 0.8);
      const ox = dx - fx * k;
      const oz = dz - fz * k;
      const d = Math.hypot(ox, oz);
      const min = a.state === 'down' ? 0.4 : 0.45;
      if (d >= min) continue;
      const push = (min - d) * Math.min(1, dt * 12);
      const nx = d > 1e-4 ? ox / d : -fz;
      const nz = d > 1e-4 ? oz / d : fx;
      a.x += nx * push;
      a.z += nz * push;
    }
  }
}

// ---------------------------------------------------------------- AI
export function assignSlots(eng: MatchEngine) {
  const b = eng.ball;
  const att = eng.possession();
  const anchor = b.carrier ?? (b.pass ? b.pass.target : null);
  const ax = anchor ? anchor.x : b.x;
  const az = anchor ? anchor.z : b.z;
  const mates = eng.teams[att].filter((p) => p !== anchor && p.state !== 'off' && p.state !== 'bound');
  const left = mates.filter((p) => p.z < az).sort((p, q) => q.z - p.z);
  const right = mates.filter((p) => p.z >= az).sort((p, q) => p.z - q.z);
  // Balance the line: more runners on the open side.
  const openRight = az < 0;
  while (openRight ? right.length < left.length - 1 : left.length < right.length - 1) {
    if (openRight) right.unshift(left.shift()!);
    else left.unshift(right.shift()!);
  }
  // Keep everyone in the order they're already standing in, so nobody crosses behind the ball.
  left.forEach((p, k) => ((p.slotSide = -1), (p.slotK = k)));
  right.forEach((p, k) => ((p.slotSide = 1), (p.slotK = k)));
  eng.slotCount = { [-1]: left.length, [1]: right.length };
  void ax;
}

export function attackSlotTarget(eng: MatchEngine, p: P, ax: number, az: number, side: Side) {
  const d = dirOf(side);
  const k = p.slotK;
  // A clean staggered line, ~6m apart, each player a little deeper; extras form a second wave.
  // Fit the line into the room on that side so nobody gets stacked on the touchline.
  const n = Math.max(1, Math.min(7, eng.slotCount[p.slotSide] ?? 7));
  const room = FIELD.halfW - 2.5 - az * p.slotSide - 4;
  // Attack style: forward-dominant = flat and tight, expansive = deeper and wider.
  const st = eng.tac[side].attack;
  const depthK = (st === 'forwards' ? 1.2 : st === 'expansive' ? 2.3 : 1.8) * eng.customTac(side).depth;
  const widthK = st === 'forwards' ? 0.85 : st === 'expansive' ? 1.12 : 1;
  const gap = clamp((room / n) * widthK * eng.customTac(side).width, 2.6, eng.cfg.sevens ? 11 : 7);
  // first wave: slots 0-6; anyone beyond forms a second wave further back, each in his own lane
  const j = k >= 7 ? k - 7 : Math.min(k, 6);
  const deep = k >= 7 ? 6 : 0;
  // forwards (1-8) hang a little flatter as pods, wingers always hold the width
  const wing = p.num === 11 || p.num === 14;
  const x = ax - d * (4.2 + j * depthK + deep + (p.num <= 8 ? -1.2 : 0));
  const zOff = wing ? Math.max((j + 0.5) * gap + 4, room - 1) : 4 + (j + 0.5) * gap;
  const z = clamp(az + p.slotSide * zOff, -FIELD.halfW + 2.5, FIELD.halfW - 2.5);
  return { x, z };
}

export function updateAI(eng: MatchEngine, dt: number) {
  const b = eng.ball;
  const att = eng.possession();
  const def = other(att);
  const dAtt = dirOf(att);
  const carrier = b.carrier;
  let fx = b.x;
  let fz = b.z;
  if (b.state === 'pass' && b.pass) {
    fx = b.pass.tx;
    fz = b.pass.tz;
  }
  const airborne = b.state === 'air' || b.state === 'ground';
  let land: { x: number; z: number } | null = null;
  if (airborne) land = eng.predictLanding();

  // ----- attack
  for (const p of eng.teams[att]) {
    if (p.state !== 'free' || p === eng.controlled && eng.isUserDriving(p)) continue;
    if (p === carrier) continue;
    if (airborne && land) continue;
    const route = eng.setPlay?.routes.get(p);
    if (route && att === 0) {
      const r = route();
      p.tx = r.x;
      p.tz = r.z;
      p.urgency = 1;
      continue;
    }
    // Project the line ahead with the carrier so support runners keep pace; at the base of a
    // ruck they sit a couple of metres deeper, ready to run onto the pass.
    const lead = carrier ? clamp(carrier.vx * dAtt, 0, 9) * 0.9 : 0;
    // At the base the line starts 2m deep and moves up ~3.5 m/s towards the gain line, so the
    // backs are already running when the scrum-half's pass arrives.
    const baseRun = eng.atBaseT >= 0 ? -3 : 0; // hold the shape, deep, until the 9 plays it
    const t = eng.attackSlotTarget(p, fx + dAtt * (lead + baseRun), fz, att);
    p.tx = t.x;
    p.tz = t.z;
    p.urgency = 0.95;
  }
  // CPU support lines: the nearest one or two run just behind the carrier's shoulders,
  // there for the offload or the pop pass
  if (att === 1 && carrier && eng.atBaseT < 0 && !eng.remote && !eng.cfg.live) {
    const n = eng.dc.decision > 0.6 ? 2 : eng.dc.decision > 0.3 ? 1 : 0;
    const sup = eng.teams[1]
      .filter((p) => p !== carrier && p.state === 'free' && (carrier.x - p.x) * dAtt > -1)
      .sort((p, q) => dist(p.x, p.z, carrier.x, carrier.z) - dist(q.x, q.z, carrier.x, carrier.z))
      .slice(0, n);
    sup.forEach((p, i) => {
      const s = n === 1 ? Math.sign(p.z - carrier.z) || 1 : i === 0 ? -1 : 1;
      p.tx = carrier.x - dAtt * 2.2 + carrier.vx * 0.3;
      p.tz = clamp(carrier.z + s * 3.2, -33, 33);
      p.urgency = 1;
    });
  }

  // ----- defence
  const defenders = eng.teams[def].filter((p) => p.state === 'free' && !(p === eng.controlled && eng.isUserDriving(p)));
  if (airborne && land) {
    // Chase the kick: two nearest from each side go to the landing spot.
    for (const side of [0, 1] as Side[]) {
      const team = eng.teams[side].filter((p) => p.state === 'free' && !(p === eng.controlled && eng.isUserDriving(p)));
      team.sort((p, q) => dist(p.x, p.z, land!.x, land!.z) - dist(q.x, q.z, land!.x, land!.z));
      team.forEach((p, i) => {
        if (i < 2) {
          p.tx = b.state === 'ground' ? b.x : land!.x;
          p.tz = b.state === 'ground' ? b.z : land!.z;
          p.urgency = 1;
        } else {
          const kickSide = b.lastSide;
          const d = dirOf(kickSide);
          p.tx = side === kickSide ? land!.x - d * 12 : land!.x - d * 6;
          p.tz = clamp(land!.z + (i - 7) * 4.5, -32, 32);
          p.urgency = side === kickSide ? 0.85 : 0.6;
        }
      });
    }
    return;
  }

  if (def === 1 && !eng.remote && !eng.cfg.live) cpuDefence(eng, att, defenders, fx, fz, dAtt);
  else {
    const attackers = eng.teams[att].filter((p) => p.state !== 'off' && p.state !== 'down' && p.state !== 'bound').sort((p, q) => p.z - q.z);
    // Chasers: up to two closest defenders hunt the carrier.
    const hunt = carrier ?? (b.pass ? b.pass.target : null);
    const sorted = [...defenders].sort((p, q) => dist(p.x, p.z, fx, fz) - dist(q.x, q.z, fx, fz));
    const chasers = new Set(eng.atBaseT >= 0 ? [] : sorted.slice(0, eng.phase === 'kickoff' ? 2 : 1));
    const fb = defenders.find((p) => p.num === 15);
    const lineDef = defenders.filter((p) => !chasers.has(p) && p !== fb).sort((p, q) => p.z - q.z);
    // Line speed: blitz rushes up, drift sits off and slides; harder CPUs get up quicker.
    const ds = eng.tac[def].defence;
    const lineGap = ds === 'blitz' ? 3.2 : ds === 'drift' ? 6 : 5;
    const lineX = fx + dAtt * (eng.atBaseT >= 0 ? 3.4 : lineGap);
    const lineUrg = (ds === 'blitz' ? 0.95 : ds === 'drift' ? 0.72 : 0.8) * eng.customTac(def).lineSpeed + (def === 1 ? eng.dc.lineSpeed : 0);
    const drift = ds === 'drift' ? 0.5 : ds === 'blitz' ? 0.2 : 0.35;
    // Even lanes centred on the ball, nudged towards the attacker in each lane.
    const n = lineDef.length;
    const spacing = Math.min(eng.cfg.sevens ? 10 : 6.2, 62 / Math.max(1, n));
    let centre = fz;
    const half = ((n - 1) / 2) * spacing;
    centre = clamp(centre, -33 + half, 33 - half);
    lineDef.forEach((p, i) => {
      const even = centre + (i - (n - 1) / 2) * spacing;
      const idx = n > 1 ? Math.round((i * (attackers.length - 1)) / (n - 1)) : 0;
      const a = attackers[idx];
      const lane = a ? a.z * drift + even * (1 - drift) : even;
      const wing = p.num === 11 || p.num === 14;
      // Wingers sit back a little to cover the kick unless blitzing.
      p.tx = lineX + dAtt * (wing ? (ds === 'blitz' ? 1.5 : 4) : 0);
      p.tz = clamp(lane, -33, 33);
      p.urgency = clamp(lineUrg, 0.5, 1);
    });
    if (fb && !chasers.has(fb)) {
      fb.tx = clamp(fx + dAtt * 20, -FIELD.tryX + 2, FIELD.tryX - 2);
      fb.tz = fz * 0.6;
      fb.urgency = 0.7;
    }
    for (const p of chasers) {
      if (hunt) {
        p.tx = hunt.x + hunt.vx * 0.35;
        p.tz = hunt.z + hunt.vz * 0.35;
      } else {
        p.tx = fx;
        p.tz = fz;
      }
      p.urgency = 1;
    }
  }

  // Holding TACKLE: the controlled defender tackles automatically once in range.
  const uc = eng.controlled;
  if (carrier && eng.phase === 'play' && eng.atBaseT < 0 && uc && eng.input.tackleHold && uc.side !== carrier.side && uc.state === 'free' && uc.tackleCD <= 0) {
    const reach = eng.dc.userHold;
    if (dist(uc.x, uc.z, carrier.x, carrier.z) <= reach && !uc.commit) eng.startTackle(uc, carrier, false);
  }
  // live: the guest's player tackles like the host's: hold TACKLE, same reach
  const rp = eng.remote?.p;
  if (rp && carrier && eng.phase === 'play' && eng.atBaseT < 0 && eng.remote!.inp.tackle && rp.side !== carrier.side && rp.state === 'free' && rp.tackleCD <= 0) {
    if (dist(rp.x, rp.z, carrier.x, carrier.z) <= eng.dc.userHold && !rp.commit) eng.startTackle(rp, carrier, false);
  }
  // CPU tackles (the user's controlled defender only tackles when the button is pressed)
  // The ball at the base of a ruck is still part of it: nobody may tackle the 9 until he plays it.
  if (carrier && eng.phase === 'play' && eng.atBaseT < 0) {
    for (const p of eng.teams[def]) {
      if (p.state !== 'free' || p.tackleCD > 0 || p.commit || (p === eng.controlled && !eng.simAi) || p === rp) continue;
      const d = dist(p.x, p.z, carrier.x, carrier.z);
      // Only tackle from in front or the side, not by catching up from behind on a sprinter.
      // (a sharp CPU cover defender can still ankle-tap from behind: eng.dc.cpuSprint)
      const fromBehind = (carrier.x - p.x) * dirOf(carrier.side) > 0.4 && Math.hypot(carrier.vx, carrier.vz) > 5 && !(def === 1 && eng.dc.cpuSprint >= 0.8 && !eng.remote && !eng.cfg.live);
      // commit inside the last ~0.3 s before contact (the tackle itself is decided at contact)
      const ux = (carrier.x - p.x) / (d || 1);
      const uz = (carrier.z - p.z) / (d || 1);
      const closing = (p.vx - carrier.vx) * ux + (p.vz - carrier.vz) * uz;
      const soon = d < 2.4 && closing > 3.5 && (d - 0.55) / closing <= 0.3;
      if ((d < CFG.tackle.cpu || soon) && !fromBehind) {
        eng.startTackle(p, carrier, false);
        if (eng.ball.carrier !== carrier) break;
      }
    }
  }
  // Loose ball pickup handled in physics. Mark dt as used.
  void dt;
}

/**
 * The CPU defensive line: one defender per channel with no bunching, the inside shoulder covered,
 * rush or drift depending on how you attack, a backfield that sits deeper when you kick, a sweeper
 * for grubbers, and two at a dangerous carrier. How well it does each of these is eng.dc.
 */
function cpuDefence(eng: MatchEngine, att: Side, defenders: P[], fx: number, fz: number, dAtt: number) {
  const dc = eng.dc;
  const b = eng.ball;
  const carrier = b.carrier;
  const hunt = carrier ?? (b.pass ? b.pass.target : null);
  const attackers = eng.teams[att].filter((p) => p.state !== 'off' && p.state !== 'down' && p.state !== 'bound').sort((p, q) => p.z - q.z);
  const wideH = Brain.habit(eng, 'wide') * dc.adapt;
  const insideH = Brain.habit(eng, 'inside') * dc.adapt;
  const kickH = Brain.habit(eng, 'kick') * dc.adapt;
  const sorted = [...defenders].sort((p, q) => dist(p.x, p.z, fx, fz) - dist(q.x, q.z, fx, fz));
  // two at a dangerous runner (decided once per carrier)
  if (hunt && eng.doubleOn !== hunt) eng.doubleOn = Brain.dangerous(eng, hunt) && rand.chance(dc.doubleTackle) ? hunt : null;
  const nChase = eng.atBaseT >= 0 ? 0 : eng.phase === 'kickoff' ? 2 : hunt && eng.doubleOn === hunt ? 2 : 1;
  const chasers = new Set(sorted.slice(0, nChase));
  const fb = defenders.find((p) => p.num === 15);
  // sweeper: when you like to kick (or they're rushing) the 9 hangs back for the grubber / chip
  const ds0 = eng.tac[1].defence;
  const rushing = dc.rush && ds0 !== 'drift' && wideH < 0.5;
  const nine = defenders.find((p) => p.num === 9);
  const sweeper = nine && !chasers.has(nine) && (kickH > 0.25 || (rushing && dc.kickIQ > 0.6)) ? nine : null;
  const lineDef = defenders.filter((p) => !chasers.has(p) && p !== fb && p !== sweeper).sort((p, q) => p.z - q.z);
  // rush when it suits; drift when you keep going wide
  const ds = rushing ? 'blitz' : wideH > 0.35 ? 'drift' : ds0;
  const lineGap = ds === 'blitz' ? 3 : ds === 'drift' ? 5.6 : 4.8;
  const lineX = fx + dAtt * (eng.atBaseT >= 0 ? 3.4 : lineGap);
  const lineUrg = (ds === 'blitz' ? 0.95 : ds === 'drift' ? 0.74 : 0.82) * eng.customTac(1).lineSpeed * eng.style[1].lineSpeed + dc.lineSpeed;
  const drift = ds === 'drift' ? 0.5 + wideH * 0.25 : ds === 'blitz' ? 0.2 : 0.35;
  const n = lineDef.length;
  const spacing = Math.min(eng.cfg.sevens ? 10 : 6.2, 62 / Math.max(1, n));
  const half = ((n - 1) / 2) * spacing;
  const centre = clamp(fz + (ds === 'drift' ? Math.sign(fz || 1) * -2 : 0), -33 + half, 33 - half);
  // the inside shoulder: which way is "inside" for the carrier (back towards the ruck / where it came from)
  const inSign = Math.sign(eng.habits.originZ - fz) || 0;
  const cover = dc.insideCover * 0.9 + insideH * 1.2;
  const lanes = lineDef.map((_p, i) => {
    const even = centre + (i - (n - 1) / 2) * spacing;
    const idx = n > 1 ? Math.round((i * (attackers.length - 1)) / (n - 1)) : 0;
    const a = attackers[idx];
    return a ? a.z * drift + even * (1 - drift) : even;
  });
  // no bunching: keep every channel at least 3.5m apart
  for (let i = 1; i < lanes.length; i++) if (lanes[i] - lanes[i - 1] < 3.5) lanes[i] = lanes[i - 1] + 3.5;
  lineDef.forEach((p, i) => {
    const wing = p.num === 11 || p.num === 14;
    let lane = lanes[i];
    // the man opposite the ball sits on its inside shoulder (stops the step back inside)
    if (Math.abs(lane - fz) < spacing * 0.6) lane += inSign * cover;
    // wingers drop back for the kick when you've been kicking (or it's a kicking spot)
    const deep = wing ? (ds === 'blitz' ? 1.5 : 4) + kickH * 9 : 0;
    p.tx = lineX + dAtt * deep;
    p.tz = clamp(lane, -33, 33);
    // rush: the line comes up together (no dog-leg), fastest opposite the ball
    p.urgency = clamp(lineUrg + (ds === 'blitz' && Math.abs(lane - fz) < 12 ? 0.08 : 0), 0.5, 1);
  });
  if (sweeper) {
    sweeper.tx = clamp(fx + dAtt * (9 + kickH * 4), -FIELD.tryX + 1, FIELD.tryX - 1);
    sweeper.tz = fz * 0.8;
    sweeper.urgency = 0.85;
  }
  if (fb && !chasers.has(fb)) {
    fb.tx = clamp(fx + dAtt * (20 + kickH * 10), -FIELD.tryX + 2, FIELD.tryX - 2);
    fb.tz = fz * 0.6;
    fb.urgency = 0.75;
  }
  let k = 0;
  for (const p of chasers) {
    if (hunt) {
      // the second man comes from the other side, so the carrier can't step both
      const side = k++ === 0 ? 0 : (Math.sign(p.z - hunt.z) || 1) * 0.8;
      p.tx = hunt.x + hunt.vx * 0.35;
      p.tz = hunt.z + hunt.vz * 0.35 + side;
    } else {
      p.tx = fx;
      p.tz = fz;
    }
    p.urgency = 1;
  }
}

export function cpuCarrier(eng: MatchEngine, dt: number, c: P) {
  if (c.side === 1 && !eng.remote && !eng.cfg.live) return smartCarrier(eng, dt, c);
  return legacyCarrier(eng, dt, c);
}

/**
 * The CPU ball carrier: runs at the biggest gap, passes to the man in space when a defender
 * commits, crashes it up with forward pods off the ruck before going wide, and kicks for
 * territory / touch / the corner when that is the better option. Quality = eng.dc.decision.
 */
function smartCarrier(eng: MatchEngine, dt: number, c: P) {
  const dc = eng.dc;
  const d = dirOf(c.side);
  const opp = eng.teams[other(c.side)];
  let steerZ = 0;
  let nearest = 99;
  let nearestP: P | null = null;
  for (const o of opp) {
    if (o.state !== 'free') continue;
    const ahead = (o.x - c.x) * d;
    const dd = dist(o.x, o.z, c.x, c.z);
    if (ahead > -1 && dd < 8) {
      steerZ -= Math.sign(o.z - c.z || 0.01) * (8 - dd) * 0.4;
      if (dd < nearest) {
        nearest = dd;
        nearestP = o;
      }
    }
  }
  if (Math.abs(c.z) > 28) steerZ -= Math.sign(c.z) * 3;
  const atBase = eng.atBaseT >= 0 && eng.ball.carrier === c;
  if (!atBase) {
    // look for the gap every so often (sharper levels look more often and see it more often)
    eng.aiGapT -= dt;
    if (eng.aiGapT <= 0) {
      eng.aiGapT = dc.reaction * 0.6;
      eng.aiGapZ = rand.chance(dc.decision) ? Brain.findGap(eng, c) : null;
    }
  }
  let tz = c.z + steerZ;
  if (!atBase && eng.aiGapZ !== null) tz = c.z + clamp(eng.aiGapZ - c.z, -6, 6) + steerZ * 0.35;
  // mismatches: a back runs at the slowest defender in front (a prop on a winger)
  if (c.num >= 9 && rand.chance(dc.decision)) {
    let weak: P | null = null;
    for (const o of opp) {
      if (o.state !== 'free') continue;
      const ahead = (o.x - c.x) * d;
      if (ahead > 0 && ahead < 12 && Math.abs(o.z - c.z) < 10 && (!weak || o.r.pace < weak.r.pace)) weak = o;
    }
    if (weak && weak.r.pace < c.r.pace - 15) tz += Math.sign(weak.z - c.z || 1) * 1.6;
  }
  c.tx = atBase ? c.x : c.x + d * 10;
  c.tz = atBase ? c.z : clamp(tz, -33, 33);
  c.urgency = atBase ? 0.1 : 1;

  eng.aiDecisionT -= dt;
  if (atBase) {
    eng.atBaseT += dt;
    // the 9 waits for his line to set (sharper 9s play it quicker)
    if (eng.atBaseT > 1.4 - dc.decision * 0.5 && (eng.attackSpread(c.side) < 3 || eng.atBaseT > 3.2)) {
      eng.atBaseT = -1;
      const toLine = FIELD.tryX - c.x * d;
      if (toLine < 6 && rand.chance(Math.min(0.85, 0.45 * eng.style[c.side].pods))) return eng.pickAndGo(c);
      if (Brain.cpuKickChoice(eng, c, true, nearest)) return;
      // forward pods: a phase or two up the middle off the 9, then the ball goes wide
      const st = eng.style[c.side];
      const podPhase = eng.phaseCount % (st.pods > 1.3 ? 4 : 3) !== 0 && rand.chance((0.25 + dc.decision * 0.35) * st.pods);
      if (podPhase) {
        const fwd = eng.teams[c.side]
          .filter((p) => p.num <= 8 && p.state === 'free' && dist(p.x, p.z, c.x, c.z) < 9 && (c.x - p.x) * d > -0.5)
          .sort((p, q) => dist(p.x, p.z, c.x, c.z) - dist(q.x, q.z, c.x, c.z))[0];
        if (fwd && eng.doPass(c, false, Brain.passHint(eng, fwd.z - c.z), true, fwd)) return;
      }
      if (!eng.nearestOpponent(c, 4.5) && rand.chance(0.12)) {
        c.vx = d * 4; // snipe round the fringe
        return;
      }
      const space = rand.chance(dc.decision) ? Brain.supportInSpace(eng, c, 22 * Math.max(1, st.wide)) : null;
      if (space && eng.doPass(c, dist(space.x, space.z, c.x, c.z) > 12, Brain.passHint(eng, space.z - c.z), true, space)) return;
      eng.doPass(c, rand.chance(0.2 * st.wide), 0, true);
    }
    return;
  }
  // contact coming: a sharp carrier times his step or fend, or gets the pass away first
  if (nearestP && nearest < 2.4 && c.sidestepT <= 0 && c.sidestepCD <= 0 && c.handoffT <= 0) {
    c.sidestepCD = 1.2;
    if (rand.chance(dc.decision)) {
      const sup = rand.chance(0.45) ? Brain.supportInSpace(eng, c, 10) : null;
      if (sup && eng.doPass(c, false, Brain.passHint(eng, sup.z - c.z), false, sup)) return;
      if (c.r.pace >= c.r.strength - 5) {
        c.sidestepT = c.stepT0 = 0.35;
        c.sideDir = Math.sign(c.z - nearestP.z) || 1;
        c.fx = c.sideDir * Math.cos(c.heading) > 0 ? 'sidestepR' : 'sidestepL';
      } else {
        c.handoffT = 0.6;
        c.fx = 'handoff';
        if (nearest < 2) eng.tryFend(c, nearestP);
      }
      return;
    }
  }
  if (eng.aiDecisionT > 0) return;
  eng.aiDecisionT = dc.reaction;
  if (Brain.cpuKickChoice(eng, c, false, nearest)) return;
  // a less savvy CPU still hoofs it from deep sometimes
  const ownDist = FIELD.tryX + c.x * d;
  if (!rand.chance(dc.kickIQ) && (c.num === 10 || c.num === 15 || c.num === 9) && ownDist < 32 && nearest < 9 && rand.chance(0.3)) {
    eng.kickTo(c, rand.range(32, 48), rand.range(-0.45, 0.45), 'punt');
    return;
  }
  if (nearest < 3.2 && nearestP) {
    // the defender is on him: give it to the man in space, or step / fend
    const sup = rand.chance(0.3 + dc.decision * 0.55) ? Brain.supportInSpace(eng, c, 14) : null;
    if (sup && eng.doPass(c, dist(sup.x, sup.z, c.x, c.z) > 10, Brain.passHint(eng, sup.z - c.z), false, sup)) return;
    const r = rand.next();
    if (r < 0.35 * (c.r.passing / 80) * (1 - dc.decision * 0.5)) {
      if (eng.doPass(c, rand.chance(0.3), 0)) return;
    }
    if (r < 0.7 && c.sidestepT <= 0 && rand.chance(c.r.pace / 160)) {
      c.sidestepT = c.stepT0 = 0.35;
      c.sideDir = Math.sign(c.z - nearestP.z) || 1;
      c.fx = c.sideDir * Math.cos(c.heading) > 0 ? 'sidestepR' : 'sidestepL';
    } else if (c.handoffT <= 0 && rand.chance(c.r.strength / 200)) {
      c.handoffT = 0.6;
      c.fx = 'handoff';
      if (nearest < 2) eng.tryFend(c, nearestP);
    }
  } else if (nearest < 6.5 && rand.chance(dc.decision * 0.3)) {
    // draw and pass: the defender has committed, the support runner outside him is free
    const sup = Brain.supportInSpace(eng, c, 12);
    if (sup) eng.doPass(c, dist(sup.x, sup.z, c.x, c.z) > 10, Brain.passHint(eng, sup.z - c.z), false, sup);
  }
}

/** The original carrier logic: the test bot on your team, and live matches. */
function legacyCarrier(eng: MatchEngine, dt: number, c: P) {
  const d = dirOf(c.side);
  const opp = eng.teams[other(c.side)];
  // steering: forward plus avoidance of defenders in front
  let steerZ = 0;
  let nearest = 99;
  let nearestP: P | null = null;
  for (const o of opp) {
    if (o.state !== 'free') continue;
    const ahead = (o.x - c.x) * d;
    const dd = dist(o.x, o.z, c.x, c.z);
    if (ahead > -1 && dd < 8) {
      steerZ -= Math.sign(o.z - c.z || 0.01) * (8 - dd) * 0.4;
      if (dd < nearest) {
        nearest = dd;
        nearestP = o;
      }
    }
  }
  if (Math.abs(c.z) > 28) steerZ -= Math.sign(c.z) * 3;
  // Target mismatches: run at the slowest defender in front (a prop on a winger).
  if ((c.side === 1 || eng.simBot) && c.num >= 9) {
    let weak: P | null = null;
    for (const o of opp) {
      if (o.state !== 'free') continue;
      const ahead = (o.x - c.x) * d;
      if (ahead > 0 && ahead < 12 && Math.abs(o.z - c.z) < 10 && (!weak || o.r.pace < weak.r.pace)) weak = o;
    }
    if (weak && weak.r.pace < c.r.pace - 15) steerZ += Math.sign(weak.z - c.z || 1) * 1.6;
  }
  const atBase = eng.atBaseT >= 0 && eng.ball.carrier === c;
  c.tx = atBase ? c.x : c.x + d * 10;
  c.tz = atBase ? c.z : clamp(c.z + steerZ, -33, 33);
  c.urgency = atBase ? 0.1 : 1;

  eng.aiDecisionT -= dt;
  if (atBase) {
    eng.atBaseT += dt;
    // The CPU scrum-half waits for its line to set before passing.
    if ((c.side === 1 || eng.simBot) && eng.atBaseT > 1.4 && (eng.attackSpread(c.side) < 3 || eng.atBaseT > 3.2)) {
      eng.atBaseT = -1;
      const toLine = FIELD.tryX - c.x * d;
      const ownHalf = c.x * d < 0;
      const kickK = { low: 0.5, balanced: 1, territory: 1.8 }[eng.tac[c.side].kicking];
      if (toLine < 6 && rand.chance(0.45)) eng.pickAndGo(c);
      else if (ownHalf && rand.chance(0.16 * kickK)) {
        eng.kickTo(c, rand.range(20, 30), rand.range(-0.25, 0.25), 'box');
        eng.say('Box kick', 'info');
      } else if (!eng.nearestOpponent(c, 4.5) && rand.chance(0.12)) {
        c.vx = d * 4; // snipe round the fringe
      } else eng.doPass(c, rand.chance(0.2), 0, true);
    }
    return;
  }
  if (c.side === 0 && !eng.simBot) return; // user team support carrier is never AI driven beyond running
  if (eng.remote?.p === c) return; // live: the guest makes the calls
  if (eng.aiDecisionT > 0) return;
  eng.aiDecisionT = 0.45;
  // tactical kick from deep
  const ownDist = FIELD.tryX + c.x * d;
  const kickK = { low: 0.45, balanced: 1, territory: 1.7 }[eng.tac[c.side].kicking];
  if ((c.num === 10 || c.num === 15 || c.num === 9) && ownDist < 32 * (kickK > 1 ? 1.4 : 1) && nearest < 9 && rand.chance(0.35 * kickK)) {
    eng.kickTo(c, rand.range(32, 48), rand.range(-0.45, 0.45), 'punt');
    return;
  }
  if (nearest < 3 && nearestP) {
    const r = rand.next();
    if (r < 0.5 * (c.r.passing / 80)) {
      if (eng.doPass(c, rand.chance(0.3), 0)) return;
    }
    if (r < 0.7 && c.sidestepT <= 0 && rand.chance(c.r.pace / 160)) {
      c.sidestepT = c.stepT0 = 0.35;
      c.sideDir = Math.sign(c.z - nearestP.z) || 1;
      c.fx = c.sideDir * Math.cos(c.heading) > 0 ? 'sidestepR' : 'sidestepL';
      if (c.side === 0) Brain.noteStep(eng, c);
    } else if (c.handoffT <= 0 && rand.chance(c.r.strength / 200)) {
      c.handoffT = 0.6;
      c.fx = 'handoff';
      if (c.side === 0) eng.spam.fend += 1;
      if (nearest < 2) eng.tryFend(c, nearestP);
    }
  }
}

export function nearestOpponent(eng: MatchEngine, p: P, within: number): P | null {
  let best: P | null = null;
  let bd = within;
  for (const o of eng.teams[other(p.side)]) {
    if (o.state !== 'free') continue;
    const d = dist(o.x, o.z, p.x, p.z);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}
