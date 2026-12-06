/**
 * A live 1v1 match between two friends. The host's phone runs the real match; the guest is
 * side 1 in it. The guest's phone runs the same match mirrored (their team is "side 0" on
 * their screen, attacking up the pitch), simulates nothing, draws the host's snapshots
 * (~20 a second, interpolated 100 ms behind, own player predicted) and sends its joystick
 * and buttons back.
 */
import type { MatchEngine } from '../../game/engine';
import type { RemoteAction } from '../../game/engine/remote';
import { newRemote } from '../../game/engine/remote';
import type { Phase, ReplayFrame } from '../../game/engine/shared';
import type { EngineEvent, EngineResult, HudState, MatchConfig } from '../../game/types';
import { buildMatch, nationTeam } from '../../state/teams';
import { getProfile } from '../../state/store';
import type { LiveLink, Msg } from './link';

export interface LiveSetup {
  code: string;
  hostId: string;
  guestId: string;
  hostName: string;
  guestName: string;
  hostTeam: string;
  guestTeam: string;
  seed: number;
  sevens: boolean;
  halfMinutes: number;
  hostRp?: number;
  guestRp?: number;
  /** Update Day: Blitz, a Chaos modifier, each player's Locker kit */
  blitz?: boolean;
  chaos?: string;
  hostKit?: import('../../data/nations').Kit;
  guestKit?: import('../../data/nations').Kit;
}

/** Same match on both phones: the host is "user", the guest is "cpu" (and the other way round on the guest's phone). */
export function liveConfig(s: LiveSetup, role: 'host' | 'guest'): MatchConfig {
  const host = nationTeam(s.hostTeam);
  const guest = nationTeam(s.guestTeam);
  const p = getProfile();
  if (s.hostKit) host.kit = s.hostKit;
  if (s.guestKit) guest.kit = s.guestKit;
  const base = role === 'host' ? buildMatch(host, guest, true, p) : buildMatch(guest, host, false, p);
  const fun = { ...(s.blitz ? { blitz: true, sevens: true, halfMinutes: 0.75, rules: 'arcade' as const } : {}), ...(s.chaos ? { chaos: s.chaos } : {}) };
  return {
    ...base,
    halfMinutes: s.halfMinutes,
    difficulty: 'medium',
    seed: s.seed,
    sevens: s.sevens,
    live: true,
    timeOfDay: 'night',
    autoSwitch: true,
    challenge: undefined,
    drill: undefined,
    ...fun,
  } as MatchConfig;
}

const PHASES: Phase[] = ['pre', 'kickoff', 'play', 'ruck', 'maul', 'scrum', 'lineout', 'placekick', 'dead', 'halftime', 'fulltime'];
const CAMS = ['game', 'placekick', 'setpiece', 'try', 'kickoff', 'replay', 'intro'] as const;
const BALL = ['held', 'pass', 'air', 'ground', 'dead'] as const;
const H = 22; // header floats

export type LiveStatus = 'ok' | 'lost' | 'left' | 'ended';
export interface LiveView {
  status: LiveStatus;
  lostFor: number;
  rtt: number;
  transport: LiveLink['transport'];
  paused: boolean;
  /** guest: tap-timing goal kick waiting */
  kick: { id: number; chance: number } | null;
  role: 'host' | 'guest';
  opp: string;
  /** an emote from the other player (floats up on screen) */
  emote: { e: string; at: number; mine: boolean } | null;
}

const flipResult = (r: EngineResult): EngineResult => ({
  userScore: r.cpuScore,
  cpuScore: r.userScore,
  userTries: r.cpuTries,
  cpuTries: r.userTries,
  user: { tries: r.cpuTries, tackles: r.match?.tackles[1] ?? 0, conversions: 0, passes: 0, penalties: 0, dropGoals: 0 },
  match: r.match && {
    possession: [r.match.possession[1], r.match.possession[0]],
    territory: [r.match.territory[1], r.match.territory[0]],
    tackles: [r.match.tackles[1], r.match.tackles[0]],
    missed: [r.match.missed[1], r.match.missed[0]],
    metres: [r.match.metres[1], r.match.metres[0]],
    lineBreaks: [r.match.lineBreaks[1], r.match.lineBreaks[0]],
    turnovers: [r.match.turnovers[1], r.match.turnovers[0]],
    penalties: [r.match.penalties[1], r.match.penalties[0]],
    potm: r.match.potm,
  },
});

export class LiveMatch {
  view: LiveView;
  /** debug: snapshot tick, buffer size, lost snapshots (guest), resyncs */
  dbg = { tick: 0, buffer: 0, lost: 0, got: 0 };
  private subs = new Set<() => void>();
  constructor(
    public link: LiveLink,
    public setup: LiveSetup,
  ) {
    this.view = { status: 'ok', lostFor: 0, rtt: 0, transport: link.transport, paused: false, kick: null, emote: null, role: link.role, opp: link.role === 'host' ? setup.guestName : setup.hostName };
    link.onChange = () => this.set({ rtt: Math.round(link.rtt), transport: link.transport });
  }
  get role() {
    return this.link.role;
  }
  subscribe(f: () => void) {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  }
  set(p: Partial<LiveView>) {
    this.view = { ...this.view, ...p };
    this.subs.forEach((f) => f());
  }
  /** guest: answer a goal kick timing bar (0..1, 1 = perfect) */
  kickTap(q: number) {
    const k = this.view.kick;
    if (!k) return;
    this.set({ kick: null });
    this.link.send({ k: 'act', a: { t: 'kickq', id: k.id, q } satisfies RemoteAction });
  }
  sendEmote(e: string) {
    this.link.send({ k: 'emo', e });
    this.set({ emote: { e, at: performance.now(), mine: true } });
  }
  leave() {
    this.set({ status: 'ended' });
    void this.link.close();
  }

  attach(eng: MatchEngine, emit: (e: EngineEvent) => void): () => void {
    Object.assign(window, { __live: this });
    return this.role === 'host' ? this.attachHost(eng) : this.attachGuest(eng, emit);
  }

  // ---------------------------------------------------------------- host
  private attachHost(eng: MatchEngine) {
    const link = this.link;
    const remote = newRemote();
    eng.remote = remote;
    let ended = false;
    let pausedByLink = false;
    let halftimeT = 0;
    const orig = eng.listener;
    eng.listener = (e) => {
      orig(e);
      switch (e.type) {
        case 'hud':
          link.sendFast({ k: 'hud', h: eng.hudForRemote() });
          break;
        case 'commentary':
        case 'shake':
        case 'pop':
        case 'tmo':
        case 'replay':
        case 'halftime':
          link.send({ k: 'ev', e });
          if (e.type === 'halftime') halftimeT = performance.now();
          break;
        case 'try':
          link.send({ k: 'ev', e: { ...e, userScored: !e.userScored } });
          break;
        case 'end':
          ended = true;
          link.send({ k: 'end', r: flipResult(e.result) });
          this.set({ status: 'ended' });
          break;
      }
    };
    // hold the kick-off until the guest's phone has loaded the match
    eng.setPaused(true);
    pausedByLink = true;
    let greeted = false;
    const greet = () => {
      if (greeted) return;
      greeted = true;
      if (pausedByLink) eng.setPaused(false);
      pausedByLink = false;
    };
    const greetT = window.setTimeout(greet, 25000);
    link.onMsg = (m: Msg) => {
      if (m.k === 'hi') greet();
      if (m.k === 'emo') this.set({ emote: { e: String(m.e), at: performance.now(), mine: false } });
      if (m.k === 'in') remote.inp = { mx: m.x as number, mz: m.z as number, sprint: !!m.s, tackle: !!m.t };
      else if (m.k === 'act') remote.actions.push(m.a as RemoteAction);
      else if (m.k === 'bye' && !ended) this.set({ status: 'left' });
      else if (m.k === 'hi') link.send({ k: 'ev', e: { type: 'commentary', text: `${this.setup.hostName} v ${this.setup.guestName}`, tone: 'info', sub: 'Live match' } });
    };
    const n = eng.players.length;
    const buf = new ArrayBuffer((H + n * 6) * 4);
    const f = new Float32Array(buf);
    let seq = 0;
    let lastKick = -1;
    let lastSnap = 0;
    const tick = window.setInterval(() => {
      const now = performance.now();
      // relay: 10 a second is plenty and keeps under the realtime limits
      if (link.transport !== 'p2p' && now - lastSnap < 95) return;
      lastSnap = now;
      const fr: ReplayFrame | null = eng.netOut;
      const b = eng.ball;
      f[0] = ++seq;
      this.dbg.tick = seq;
      f[1] = b.x;
      f[2] = b.y;
      f[3] = b.z;
      f[4] = b.vx;
      f[5] = b.vy;
      f[6] = b.vz;
      f[7] = fr ? Number(fr.flying) : 0;
      f[8] = BALL.indexOf(b.state);
      f[9] = b.carrier ? eng.players.indexOf(b.carrier) : -1;
      f[10] = remote.p ? eng.players.indexOf(remote.p) : -1;
      f[11] = PHASES.indexOf(eng.phase);
      f[12] = CAMS.indexOf(eng.camMode);
      f[13] = eng.placeSide;
      let m1 = 0;
      let m2 = 0;
      eng.players.forEach((p, i) => {
        if (p.state !== 'off') return;
        if (i < 15) m1 |= 1 << i;
        else m2 |= 1 << (i - 15);
      });
      f[14] = m1;
      f[15] = m2;
      f[16] = Number(eng.paused || pausedByLink);
      f[20] = eng.camFocus ? eng.players.indexOf(eng.camFocus) : -1;
      f[21] = eng.time;
      if (fr) {
        f[17] = fr.bx;
        f[18] = fr.by;
        f[19] = fr.bz;
        f.set(fr.p, H);
      }
      link.sendFast(buf.slice(0));
      // a goal kick for the guest: ask for their timing tap
      if (remote.kick && remote.kick.id !== lastKick) {
        lastKick = remote.kick.id;
        link.send({ k: 'kick', id: remote.kick.id, chance: remote.kick.p });
      }
      // half time: carry on after 12 s so nobody is left waiting
      if (halftimeT && eng.phase === 'halftime' && now - halftimeT > 12000) {
        halftimeT = 0;
        eng.continueSecondHalf();
      }
      // connection: freeze the match while the guest is gone, give up after 30 s
      const silent = link.silentFor;
      if (!greeted) return;
      if (!ended && silent > 3000 && this.view.status === 'ok') {
        this.set({ status: 'lost' });
        if (!eng.paused) {
          eng.setPaused(true);
          pausedByLink = true;
        }
      } else if (this.view.status === 'lost') {
        if (silent < 1500) {
          this.set({ status: 'ok', lostFor: 0 });
          if (pausedByLink) eng.setPaused(false);
          pausedByLink = false;
        } else {
          this.set({ lostFor: Math.round(silent / 1000) });
          if (silent > 30000) this.set({ status: 'left' });
        }
      }
    }, 50);
    return () => {
      clearInterval(tick);
      clearTimeout(greetT);
      eng.listener = orig;
      eng.remote = null;
    };
  }

  // ---------------------------------------------------------------- guest
  private attachGuest(eng: MatchEngine, emit: (e: EngineEvent) => void) {
    const link = this.link;
    const n = eng.players.length;
    const half = n / 2;
    const map = (i: number) => (i < 0 ? -1 : (i + half) % n); // host index -> my index
    type Snap = { at: number; f: Float32Array };
    const snaps: Snap[] = [];
    let lastSeq = 0;
    let firedSeq = 0;
    let ended = false;
    link.onBin = (b) => {
      const f = new Float32Array(b);
      if (f[0] <= lastSeq) return; // late / out of order
      if (lastSeq && f[0] > lastSeq + 1) this.dbg.lost += f[0] - lastSeq - 1;
      this.dbg.got++;
      this.dbg.tick = f[0];
      lastSeq = f[0];
      snaps.push({ at: performance.now(), f });
      if (snaps.length > 12) snaps.shift();
      this.dbg.buffer = snaps.length;
    };
    link.onMsg = (m: Msg) => {
      if (m.k === 'emo') this.set({ emote: { e: String(m.e), at: performance.now(), mine: false } });
      else if (m.k === 'hud') emit({ type: 'hud', hud: m.h as HudState });
      else if (m.k === 'ev') {
        const e = m.e as EngineEvent;
        emit(e);
        // the guest's own replay flag drives the replay camera
        if (e.type === 'replay') eng.camMode = e.active ? 'replay' : 'game';
      } else if (m.k === 'kick') this.set({ kick: { id: m.id as number, chance: m.chance as number } });
      else if (m.k === 'end') {
        ended = true;
        this.set({ status: 'ended' });
        emit({ type: 'end', result: m.r as EngineResult });
      } else if (m.k === 'bye' && !ended) this.set({ status: 'left' });
    };
    link.send({ k: 'hi' });

    const out: ReplayFrame = { p: new Float32Array(n * 6), bx: 0, by: 0, bz: 0, flying: false };
    const lerpA = (a: number, b: number, u: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
    let lastVel = { x: 0, z: 0 };
    eng.netGuest = () => {
      if (snaps.length === 0) return null;
      const now = performance.now();
      const delay = link.transport === 'p2p' ? 100 : 230;
      const t = now - delay;
      let a = snaps[0];
      let b = snaps[snaps.length - 1];
      for (let i = 0; i < snaps.length - 1; i++) {
        if (snaps[i].at <= t && snaps[i + 1].at >= t) {
          a = snaps[i];
          b = snaps[i + 1];
          break;
        }
      }
      const span = b.at - a.at;
      const u = span > 0 ? Math.min(1, Math.max(0, (t - a.at) / span)) : 1;
      const fa = a.f;
      const fb = b.f;
      const newest = snaps[snaps.length - 1].f;
      const mine = map(newest[10]);
      // positions: host index i -> my index, mirrored (x, z) -> (-x, -z), heading + PI
      for (let i = 0; i < n; i++) {
        const j = map(i);
        const oa = H + i * 6;
        const o = j * 6;
        out.p[o] = -(fa[oa] + (fb[oa] - fa[oa]) * u);
        out.p[o + 1] = -(fa[oa + 1] + (fb[oa + 1] - fa[oa + 1]) * u);
        out.p[o + 2] = lerpA(fa[oa + 2], fb[oa + 2], u) + Math.PI;
        out.p[o + 3] = fb[oa + 3];
        out.p[o + 4] = fb[oa + 4];
        // one-shot animations fire once per snapshot
        out.p[o + 5] = b.f[0] !== firedSeq ? fb[oa + 5] : -1;
      }
      firedSeq = b.f[0];
      // own player: show where the host has them now, nudged along by the joystick
      if (mine >= 0) {
        const ni = (mine + half) % n;
        const o = mine * 6;
        const lead = Math.min(0.25, (link.rtt / 2 + delay) / 1000);
        const prev = snaps.length > 1 ? snaps[snaps.length - 2] : null;
        if (prev) {
          const dt = (snaps[snaps.length - 1].at - prev.at) / 1000 || 0.05;
          const vx = -(newest[H + ni * 6] - prev.f[H + ni * 6]) / dt;
          const vz = -(newest[H + ni * 6 + 1] - prev.f[H + ni * 6 + 1]) / dt;
          lastVel = { x: lastVel.x * 0.6 + vx * 0.4, z: lastVel.z * 0.6 + vz * 0.4 };
        }
        const px = -newest[H + ni * 6] + lastVel.x * lead * 0.6;
        const pz = -newest[H + ni * 6 + 1] + lastVel.z * lead * 0.6;
        out.p[o] += (px - out.p[o]) * 0.7;
        out.p[o + 1] += (pz - out.p[o + 1]) * 0.7;
      }
      out.bx = -(fa[17] + (fb[17] - fa[17]) * u);
      out.by = fa[18] + (fb[18] - fa[18]) * u;
      out.bz = -(fa[19] + (fb[19] - fa[19]) * u);
      out.flying = fb[7] > 0.5;
      // keep the engine's own state in step so the camera, selector and HUD behave
      const m1 = fb[14];
      const m2 = fb[15];
      eng.players.forEach((p, j) => {
        const i = (j + half) % n;
        const off = i < 15 ? (m1 & (1 << i)) !== 0 : (m2 & (1 << (i - 15))) !== 0;
        if (off) p.state = 'off';
        else if (p.state === 'off') p.state = 'free';
        p.x = out.p[j * 6];
        p.z = out.p[j * 6 + 1];
        p.heading = p.face = out.p[j * 6 + 2];
      });
      const ball = eng.ball;
      ball.x = out.bx;
      ball.y = out.by;
      ball.z = out.bz;
      ball.vx = -fb[4];
      ball.vy = fb[5];
      ball.vz = -fb[6];
      ball.state = BALL[fb[8]] ?? 'dead';
      ball.carrier = fb[9] >= 0 ? eng.players[map(fb[9])] : null;
      ball.pass = null;
      eng.phase = PHASES[fb[11]] ?? eng.phase;
      const cam = CAMS[fb[12]];
      if (eng.camMode === 'intro' && cam !== 'intro') eng.skipIntro();
      if (eng.camMode !== 'intro' && cam && cam !== 'intro') eng.camMode = cam;
      eng.placeSide = (1 - fb[13]) as 0 | 1;
      eng.controlled = mine >= 0 ? eng.players[mine] : null;
      eng.camFocus = fb[20] >= 0 ? eng.players[map(fb[20])] : null;
      if (this.view.paused !== fb[16] > 0.5) this.set({ paused: fb[16] > 0.5 });
      return out;
    };

    // input: joystick + buttons to the host, mirrored into the host's world
    const inp = eng.input;
    let lastSent = '';
    let lastIn = 0;
    let lastHi = performance.now();
    const tick = window.setInterval(() => {
      const now = performance.now();
      // keep saying hello until the host's snapshots arrive (they may still be loading)
      if (lastSeq === 0 && now - lastHi > 1000) {
        lastHi = now;
        link.send({ k: 'hi' });
      }
      const { fx, fz, rx, rz } = eng.camAxes();
      const wx = rx * inp.moveX + fx * inp.moveY;
      const wz = rz * inp.moveX + fz * inp.moveY;
      const msg = { k: 'in', x: +(-wx).toFixed(2), z: +(-wz).toFixed(2), s: inp.sprint || inp.sprintHold ? 1 : 0, t: inp.tackleHold ? 1 : 0 };
      const key = `${msg.x},${msg.z},${msg.s},${msg.t}`;
      // p2p: 30 a second; relay: only when it changes (or every 0.5 s)
      if (link.transport === 'p2p' || key !== lastSent || now - lastIn > 500) {
        if (link.transport === 'p2p' || now - lastIn > 90) {
          link.sendFast(msg);
          lastSent = key;
          lastIn = now;
        }
      }
      const crs = eng.camRightSign();
      for (const a of inp.actions.splice(0)) {
        let r: RemoteAction | null = null;
        switch (a.type) {
          case 'pass':
            r = { t: 'pass', zs: (-(a.dir * crs) || 0) as -1 | 0 | 1, long: a.long };
            break;
          case 'basePass':
            r = { t: 'pass', zs: (-(a.dir * crs) || 0) as -1 | 0 | 1, long: false };
            break;
          case 'kick':
            r = { t: 'kick', kind: a.kind === 'grubber' || a.kind === 'box' || a.kind === 'chip' ? a.kind : 'punt', dist: a.dist, ang: -((a.angle * Math.PI) / 180) * crs };
            break;
          case 'sidestep':
            r = { t: 'step' };
            break;
          case 'handoff':
            r = { t: 'fend' };
            break;
          case 'tackle':
          case 'dive':
            r = { t: 'dive' };
            break;
          case 'switch':
            r = { t: 'switch' };
            break;
          case 'scrumPush':
            r = { t: 'push' };
            break;
          case 'catch':
            r = { t: 'catch' };
            break;
          case 'addPlayer':
            r = { t: 'addPlayer' };
            break;
          case 'ruckContest':
            r = { t: 'ruckContest' };
            break;
          case 'ruckFan':
            r = { t: 'ruckFan' };
            break;
          case 'pickGo':
            r = { t: 'pickGo' };
            break;
          case 'diveTry':
            r = { t: 'diveTry' };
            break;
        }
        if (r) link.send({ k: 'act', a: r });
      }
      // connection watch
      const silent = link.silentFor;
      if (!ended && this.view.status === 'ok' && silent > 3000) this.set({ status: 'lost' });
      else if (this.view.status === 'lost') {
        if (silent < 1500) this.set({ status: 'ok', lostFor: 0 });
        else {
          this.set({ lostFor: Math.round(silent / 1000) });
          if (silent > 30000) this.set({ status: 'left' });
          // the direct link died: ask the host to set it up again
          if (silent > 5000 && Math.round(silent / 1000) % 6 === 0) link.askRtc();
        }
      }
    }, 33);
    return () => {
      clearInterval(tick);
      eng.netGuest = null;
    };
  }
}
