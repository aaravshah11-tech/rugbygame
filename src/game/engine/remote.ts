/**
 * Live 1v1: the second player (the "guest") controls side 1 inside the host's engine.
 * The host runs the whole match; the guest's phone only draws snapshots and sends this input.
 * Directions arrive in the host's world space (the guest's view is mirrored, so the guest
 * flips them before sending).
 */
import type { MatchEngine } from '../engine';
import { clamp } from '../../util/rng';
import { dirOf, dist } from './shared';
import type { P } from './shared';

export type RemoteAction =
  | { t: 'pass'; zs: -1 | 0 | 1; long: boolean }
  | { t: 'kick'; kind: 'punt' | 'grubber' | 'box' | 'chip'; dist: number; ang: number }
  | { t: 'step' }
  | { t: 'fend' }
  | { t: 'dive' }
  | { t: 'switch' }
  | { t: 'push' }
  | { t: 'kickq'; id: number; q: number }
  | { t: 'catch' }
  | { t: 'addPlayer' }
  | { t: 'ruckContest' }
  | { t: 'ruckFan' }
  | { t: 'pickGo' }
  | { t: 'diveTry' };

export interface RemoteInput {
  /** world-space joystick, length 0..1 */
  mx: number;
  mz: number;
  sprint: boolean;
  tackle: boolean;
}

export interface RemoteState {
  inp: RemoteInput;
  p: P | null;
  actions: RemoteAction[];
  /** a goal kick waiting for the guest's timing tap */
  kick: { id: number; p: number; resolve: (q: number) => void } | null;
  /** last CATCH press (engine time) */
  catchT: number;
  /** the guest at the current ruck: contest strength (0..1) or fan out */
  ruckContest: number;
  ruckFan: boolean;
}

export const newRemote = (): RemoteState => ({ inp: { mx: 0, mz: 0, sprint: false, tackle: false }, p: null, actions: [], kick: null, catchT: -9, ruckContest: 0, ruckFan: false });

/** Pick the side-1 player the guest controls: the carrier, the pass target, or the best defender. */
export function remoteControl(eng: MatchEngine) {
  const r = eng.remote;
  if (!r) return;
  const b = eng.ball;
  if (b.carrier && b.carrier.side === 1) return void (r.p = b.carrier);
  if (b.state === 'pass' && b.pass && b.pass.target.side === 1) return void (r.p = b.pass.target);
  const carrier = b.carrier ?? (b.state === 'pass' && b.pass ? b.pass.target : null);
  if (carrier && carrier.side === 0 && !(r.inp.tackle && r.p?.state === 'free')) {
    const score = (p: P) => dist(p.x, p.z, carrier.x, carrier.z) + ((carrier.x - p.x) * dirOf(0) > 0 ? 6 : 0);
    const best = eng.teams[1].filter((p) => p.state === 'free').sort((p, q) => score(p) - score(q))[0];
    if (best && (!r.p || r.p.state !== 'free' || score(best) + 1.5 < score(r.p))) r.p = best;
  }
  if (!r.p || r.p.state !== 'free') {
    const free = eng.teams[1].filter((p) => p.state === 'free').sort((p, q) => dist(p.x, p.z, b.x, b.z) - dist(q.x, q.z, b.x, b.z));
    if (free[0]) r.p = free[0];
  }
}

/** The guest's buttons. */
export function remoteActions(eng: MatchEngine) {
  const r = eng.remote;
  if (!r) return;
  const c = r.p;
  const live = eng.phase === 'play' || eng.phase === 'kickoff';
  const hasBall = !!c && eng.ball.carrier === c && eng.ball.state === 'held';
  for (const a of r.actions.splice(0)) {
    switch (a.t) {
      case 'pass':
        // doPass maps the hint through the host camera; undo that so zs stays a world direction
        if (hasBall && live && eng.atBaseT < 0) eng.doPass(c!, a.long, (a.zs * eng.camRightSign()) as -1 | 0 | 1);
        else if (hasBall && eng.atBaseT >= 0) {
          eng.atBaseT = -1;
          eng.doPass(c!, false, (a.zs * eng.camRightSign()) as -1 | 0 | 1, true);
        }
        break;
      case 'kick':
        if (hasBall && live) eng.kickTo(c!, clamp(a.dist, 8, 55), clamp(a.ang, -0.7, 0.7), a.kind === 'chip' ? 'chip' : a.kind);
        break;
      case 'step':
        if (hasBall && c!.sidestepT <= 0) {
          c!.sidestepT = 0.35;
          c!.sideDir = Math.sign(r.inp.mz) || 1;
          c!.fx = c!.sideDir * Math.cos(c!.heading) > 0 ? 'sidestepR' : 'sidestepL';
        }
        break;
      case 'fend':
        if (hasBall && c!.handoffT <= 0) {
          c!.handoffT = 0.6;
          c!.fx = 'handoff';
          const o = eng.nearestOpponent(c!, 2);
          if (o) eng.tryFend(c!, o);
        }
        break;
      case 'dive': {
        const carrier = eng.ball.carrier;
        if (c && carrier && carrier.side === 0 && c.state === 'free' && c.tackleCD <= 0 && dist(c.x, c.z, carrier.x, carrier.z) < 3.4) {
          c.diveT = 0.45;
          c.fx = 'dive';
          const n = dist(c.x, c.z, carrier.x, carrier.z) || 1;
          c.vx = ((carrier.x - c.x) / n) * 7;
          c.vz = ((carrier.z - c.z) / n) * 7;
          eng.after(0.25, () => {
            if (eng.ball.carrier === carrier && eng.phase === 'play' && dist(c.x, c.z, carrier.x, carrier.z) < 2.2) eng.attemptTackle(c, carrier, true);
          });
        }
        break;
      }
      case 'switch': {
        const b = eng.ball;
        const free = eng.teams[1].filter((p) => p.state === 'free' && p !== c).sort((p, q) => dist(p.x, p.z, b.x, b.z) - dist(q.x, q.z, b.x, b.z));
        if (free[0] && !(b.carrier && b.carrier.side === 1)) r.p = free[0];
        break;
      }
      case 'push':
        if (eng.scrum && eng.scrum.stage === 'push') eng.scrum.cpu = Math.min(3.2, eng.scrum.cpu + 0.42);
        if (eng.maul) eng.maul.cpuPush = Math.min(3.4, eng.maul.cpuPush + 0.12);
        break;
      case 'catch':
        r.catchT = eng.time;
        break;
      case 'addPlayer':
        if (eng.ruck) eng.addToRuck(1);
        break;
      case 'ruckContest':
        if (eng.ruck && eng.ruck.att === 0 && !r.ruckFan) {
          if (r.ruckContest === 0) eng.addToRuck(1); // a jackal goes in over the ball
          r.ruckContest = Math.min(1, r.ruckContest + 0.09);
        }
        break;
      case 'ruckFan':
        if (eng.ruck && eng.ruck.att === 0 && r.ruckContest === 0) r.ruckFan = true;
        break;
      case 'pickGo':
        if (hasBall && eng.atBaseT >= 0) eng.pickAndGo(c!);
        break;
      case 'diveTry':
        if (hasBall && live && c!.diveT <= 0) {
          c!.diveT = 0.55;
          c!.vx = dirOf(c!.side) * 8.5;
          c!.fx = 'dive';
        }
        break;
      case 'kickq':
        if (r.kick && r.kick.id === a.id) {
          const k = r.kick;
          r.kick = null;
          k.resolve(clamp(a.q, 0, 1));
        }
        break;
    }
  }
}

/** Live goal kick for the guest: wait for their timing tap (or 9 s), then kick. */
export function remoteGoalKick(eng: MatchEngine, chance: number, kick: (aimErr: number) => void) {
  const r = eng.remote!;
  const id = Math.floor(Math.random() * 1e9);
  let done = false;
  const go = (q: number) => {
    if (done) return;
    done = true;
    // a perfect tap is worth +25% on the kicker's own chance, a bad one -45%
    const p = clamp(chance + (q - 0.6) * 0.7, 0.05, 0.97);
    const success = Math.random() < p;
    kick(success ? (Math.random() - 0.5) * 1.2 : (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 5));
  };
  r.kick = { id, p: chance, resolve: go };
  eng.after(9, () => {
    if (r.kick?.id === id) r.kick = null;
    go(0.45);
  });
}
