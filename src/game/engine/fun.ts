/**
 * Update Day: Rugby Rumble (arcade), Blitz (90 seconds) and Chaos modifiers.
 * Everything arcade lives here; the engine calls these hooks at a handful of points.
 */
import * as THREE from 'three';
import type { MatchEngine } from '../engine';
import { FIELD } from '../field';
import { BALL_SCALE } from '../model';
import { audio } from '../../util/audio';
import { haptic } from '../../util/haptics';
import { rand } from '../../util/rng';
import { dirOf, dist, other } from './shared';
import type { P, Side } from './shared';

export type Modifier = 'ice' | 'lowgrav' | 'allprops' | 'golden' | 'double' | 'tiny' | 'fog' | 'mirror' | 'rain' | 'superkick';
export const MODIFIERS: { id: Modifier; name: string; desc: string; icon: string }[] = [
  { id: 'ice', name: 'Ice Pitch', desc: 'Players slide when they turn', icon: '🧊' },
  { id: 'lowgrav', name: 'Low Gravity', desc: 'Huge kicks, floaty bodies', icon: '🌙' },
  { id: 'allprops', name: 'All Props', desc: 'Everyone is a big slow forward', icon: '🦏' },
  { id: 'golden', name: 'Golden Try', desc: 'Next try wins it', icon: '🏆' },
  { id: 'double', name: 'Double Points', desc: 'Every score counts twice', icon: '✖️2' },
  { id: 'tiny', name: 'Tiny Pitch', desc: 'Half the space, twice the chaos', icon: '🤏' },
  { id: 'fog', name: 'Fog', desc: 'You can only see what is close', icon: '🌫️' },
  { id: 'mirror', name: 'Mirror', desc: 'Left is right, right is left', icon: '🪞' },
  { id: 'rain', name: 'Rain Storm', desc: 'Slippery ball, more knock-ons', icon: '⛈️' },
  { id: 'superkick', name: 'Super Kickers', desc: 'Every kick is a bomb', icon: '💣' },
];
export const modifierInfo = (m?: Modifier) => MODIFIERS.find((x) => x.id === m);
export const randomModifier = (): Modifier => MODIFIERS[Math.floor(Math.random() * MODIFIERS.length)].id;

export type PowerKind = 'speed' | 'magnet' | 'giant' | 'brick' | 'rocket';
export const POWERS: Record<PowerKind, { name: string; icon: string; color: string }> = {
  speed: { name: 'Speed Boots', icon: '👟', color: '#ffd23f' },
  magnet: { name: 'Magnet Hands', icon: '🧲', color: '#ff5a6e' },
  giant: { name: 'Giant Ball', icon: '🏉', color: '#eb8f48' },
  brick: { name: 'Brick Wall', icon: '🧱', color: '#c86b4a' },
  rocket: { name: 'Rocket Kick', icon: '🚀', color: '#5cc8ff' },
};

interface SideFx {
  speedUntil: number;
  magnetUntil: number;
  brick: boolean;
  rocket: boolean;
  fireUntil: number;
}
export interface FunState {
  rumble: boolean;
  blitz: boolean;
  mod: Modifier | null;
  /** tap-and-go instead of scrums and lineouts, quick rucks, tries only */
  arcade: boolean;
  side: [SideFx, SideFx];
  lastTry: { side: Side; n: number } | null;
  giant: boolean;
  pickups: { kind: PowerKind; x: number; z: number; sprite: THREE.Sprite }[];
  nextSpawn: number;
  goldenOT: boolean;
  megaHits: [number, number];
  powerups: [number, number];
  glows: THREE.Sprite[];
  fieldBackup: typeof FIELD | null;
  pendingPass: number | null;
  trail: number;
  mist: number;
}

const fx = (): SideFx => ({ speedUntil: 0, magnetUntil: 0, brick: false, rocket: false, fireUntil: 0 });

export function initFun(eng: MatchEngine): FunState {
  const c = eng.cfg;
  const f: FunState = {
    rumble: !!c.rumble,
    blitz: !!c.blitz,
    mod: (c.chaos as Modifier) ?? null,
    arcade: !!(c.rumble || c.blitz),
    side: [fx(), fx()],
    lastTry: null,
    giant: false,
    pickups: [],
    nextSpawn: 20,
    goldenOT: false,
    megaHits: [0, 0],
    powerups: [0, 0],
    glows: [],
    fieldBackup: null,
    pendingPass: null,
    trail: 0,
    mist: 0,
  };
  // Tiny Pitch: shrink the field before the stadium is built (restored on dispose)
  if (f.mod === 'tiny') {
    f.fieldBackup = { ...FIELD };
    FIELD.tryX = 34;
    FIELD.deadX = 41;
    FIELD.halfW = 22;
  }
  return f;
}

export function disposeFun(eng: MatchEngine) {
  const f = eng.fun;
  if (f?.fieldBackup) Object.assign(FIELD, f.fieldBackup);
}

/** After the stadium and teams exist. */
export function setupFunScene(eng: MatchEngine) {
  const f = eng.fun;
  if (f.mod === 'fog') {
    const col = new THREE.Color('#9aa3ad');
    eng.scene.fog = new THREE.Fog(col, 6, 30);
  }
  if (f.mod === 'rain') eng.cfg.weather = 'rain';
  // Tiny Pitch: new white lines and the old space shaded out
  if (f.mod === 'tiny') {
    const line = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const shade = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false });
    const strip = (w: number, d: number, x: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, 0.03, z);
      eng.scene.add(mesh);
    };
    const { tryX: X, halfW: W } = FIELD;
    for (const s of [-1, 1]) {
      strip(X * 2, 0.25, 0, s * W, line); // touchlines
      strip(0.25, W * 2, s * X, 0, line); // try lines
      strip(160, 40, 0, s * (W + 20), shade); // outside the touchlines
      strip(40, W * 2, s * (FIELD.deadX + 20), 0, shade); // beyond the dead-ball line
    }
  }
  // snow pitch: keep the falling snow but thin the haze so the play stays readable
  if (eng.cfg.snow && eng.scene.fog instanceof THREE.FogExp2) eng.scene.fog.density = 0.0012;
  // ON FIRE glows: one soft sprite under each player, hidden until a team catches fire
  const tex = glowTexture();
  for (let i = 0; i < eng.players.length; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#ff7a1a', transparent: true, opacity: 0.85, depthWrite: false }));
    s.scale.set(2.2, 2.2, 1);
    s.visible = false;
    eng.scene.add(s);
    f.glows.push(s);
  }
  // Big Head
  if (eng.cfg.bigHead) for (const p of eng.players) p.av.setHeadScale?.(1.9);
}

let glowTex: THREE.Texture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.4, 'rgba(255,200,80,0.6)');
  grd.addColorStop(1, 'rgba(255,120,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
function iconTexture(icon: string, color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.beginPath();
  g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.font = '64px serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(icon, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- rules
export const onFire = (eng: MatchEngine, side: Side) => !!eng.fun && eng.time < eng.fun.side[side].fireUntil;

export function speedMult(eng: MatchEngine, p: P) {
  const f = eng.fun;
  if (!f) return 1;
  let m = 1;
  if (f.rumble) m *= 1.15;
  if (f.mod === 'allprops') m *= 0.85;
  const s = f.side[p.side];
  if (eng.time < s.speedUntil) m *= 1.4;
  if (eng.time < s.fireUntil) m *= 1.2;
  if ((p.burstUntil ?? 0) > eng.time) m *= 1.25;
  return m;
}
/** acceleration multiplier (Ice Pitch: you slide) */
export const accMult = (eng: MatchEngine) => (eng.fun?.mod === 'ice' ? 0.28 : 1);
/** ball gravity multiplier (Low Gravity: kicks fly) */
export const gravMult = (eng: MatchEngine) => (eng.fun?.mod === 'lowgrav' ? 0.45 : 1);
/** kick distance: Rocket Kick (x2, once) and Super Kickers */
export function kickMult(eng: MatchEngine, side: Side) {
  const f = eng.fun;
  if (!f) return 1;
  let m = f.mod === 'superkick' ? 1.6 : 1;
  if (f.side[side].rocket) {
    f.side[side].rocket = false;
    m *= 2;
    if (side === 0) eng.pop('ROCKET KICK!', 'big');
  }
  return m;
}
export const surePass = (eng: MatchEngine, side: Side) => !!eng.fun && eng.time < eng.fun.side[side].magnetUntil;
export const slippery = (eng: MatchEngine) => (eng.fun?.mod === 'rain' ? 0.07 : 0);
export const mirrored = (eng: MatchEngine) => eng.fun?.mod === 'mirror';
export const scoreMult = (eng: MatchEngine) => (eng.fun?.mod === 'double' ? 2 : 1);
/** golden try overtime (Blitz) or the Golden Try modifier: the next try ends it */
export const goldenNow = (eng: MatchEngine) => !!eng.fun && (eng.fun.goldenOT || eng.fun.mod === 'golden');

/** Rumble/Blitz: no scrums or lineouts, the team just taps and goes. Returns true if handled. */
export function tapAndGo(eng: MatchEngine, side: Side, x: number, z: number) {
  if (!eng.fun?.arcade) return false;
  eng.say('Tap and go!', side === 0 ? 'good' : 'info');
  eng.ballToNine(side, x, Math.max(-FIELD.halfW + 6, Math.min(FIELD.halfW - 6, z)));
  return true;
}

/** Tackle hook: Brick Wall makes it certain; Rumble turns big hits into MEGA HITs. */
export function forceTackle(eng: MatchEngine, t: P) {
  return !!eng.fun?.side[t.side].brick;
}
export function isMegaHit(eng: MatchEngine, t: P, big: boolean) {
  const f = eng.fun;
  if (!f) return false;
  if (f.side[t.side].brick) {
    f.side[t.side].brick = false;
    return true;
  }
  return f.rumble && (big || rand.chance(0.22));
}
export function megaHit(eng: MatchEngine, t: P, c: P) {
  const f = eng.fun;
  f.megaHits[t.side]++;
  // the carrier is launched: up, back and spinning (the engine flies them while they're down)
  c.flyVy = 7.5;
  c.lift = 0.05;
  c.spin = (Math.random() < 0.5 ? -1 : 1) * 9;
  c.vx = -dirOf(c.side) * 9 + (Math.random() - 0.5) * 3;
  c.vz += (Math.random() - 0.5) * 6;
  c.timer = 2.4;
  // your Locker tackle style
  const style = t.side === 0 ? eng.cfg.tackleStyle : undefined;
  const banner = style === 'thunder' ? 'THUNDERSTRUCK!' : style === 'avalanche' ? 'AVALANCHE!' : 'MEGA HIT!';
  if (style === 'avalanche') eng.particles.puff(c.x, 0.5, c.z, 1, 1, 1, 70, 6, 0.6, 1);
  if (style === 'thunder') audio.thud(1.6);
  eng.pop(banner, 'big');
  eng.say(t.side === 0 ? banner : 'Flattened!', t.side === 0 ? 'big' : 'bad');
  eng.emit({ type: 'shake', power: 1 });
  audio.thud(1.4);
  audio.cheer(1.3);
  haptic('bighit');
  eng.tackleZoomT = 1.2;
  // slow motion for a beat
  eng.timeScale = 0.3;
  setTimeout(() => (eng.timeScale = 1), 900);
  if (eng.cfg.snow) eng.particles.puff(c.x, 0.4, c.z, 1, 1, 1, 40, 4, 0.5);
}

/** Tries: points, ON FIRE, Giant Ball bonus, golden try. Returns the points for the try. */
export function onTry(eng: MatchEngine, side: Side): { pts: number; endNow: boolean; skipConversion: boolean } {
  const f = eng.fun;
  let pts = 5 * scoreMult(eng);
  if (!f) return { pts, endNow: false, skipConversion: false };
  if (f.giant) {
    pts += 3;
    f.giant = false;
    eng.ballMesh.scale.setScalar(BALL_SCALE);
    eng.pop('GIANT BALL +3!', 'big');
  }
  // a try by the other team puts out the fire
  f.side[other(side)].fireUntil = 0;
  f.lastTry = f.lastTry && f.lastTry.side === side ? { side, n: f.lastTry.n + 1 } : { side, n: 1 };
  if (f.rumble && f.lastTry.n >= 2 && eng.time >= f.side[side].fireUntil) {
    f.side[side].fireUntil = eng.time + 60;
    eng.after(1.2, () => {
      eng.pop("THEY'RE ON FIRE!", 'big');
      eng.say("THEY'RE ON FIRE!", side === 0 ? 'big' : 'bad', '+20% speed · unstoppable sidesteps');
      audio.cheer(1.4);
    });
  }
  const endNow = goldenNow(eng);
  return { pts, endNow, skipConversion: f.arcade };
}

/** Sidestepping while on fire (or spinning) can't be tackled. */
export const unstoppable = (eng: MatchEngine, c: P) => (c.sidestepT > 0 && onFire(eng, c.side)) || (c.spinT ?? 0) > 0;

// ---------------------------------------------------------------- tricks (Rumble)
/** PASS in Rumble: wait a beat for a second tap (behind-the-back). Returns true if handled. */
export function rumblePass(eng: MatchEngine, c: P, long: boolean, dir: -1 | 0 | 1) {
  const f = eng.fun;
  if (!f?.rumble) return false;
  if (f.pendingPass !== null) {
    // second tap: behind the back
    f.pendingPass = null;
    if (eng.doPass(c, long, dir)) {
      c.fx = 'pass';
      eng.pop('BEHIND THE BACK!', 'good');
      audio.cheer(0.8);
      const t = eng.ball.pass?.target;
      if (t) t.burstUntil = eng.time + 1.6;
    }
    return true;
  }
  f.pendingPass = eng.time;
  eng.after(0.22, () => {
    if (f.pendingPass === null) return;
    f.pendingPass = null;
    if (eng.ball.carrier === c) eng.doPass(c, long, dir);
  });
  return true;
}
/** SIDESTEP in Rumble is a spin move. */
export function spinMove(eng: MatchEngine, c: P) {
  if (!eng.fun?.rumble) return false;
  c.spinT = 0.6;
  c.sidestepT = c.stepT0 = 0.45;
  c.sidestepCD = 1.2;
  c.sideDir = c.z > 0 ? -1 : 1;
  c.fx = 'sidestepR';
  eng.pop('SPIN!', 'good');
  return true;
}

// ---------------------------------------------------------------- celebrations
export type Celebration = 'classic' | 'backflip' | 'dogpile' | 'slide' | 'snowangel' | 'unwrap';
export function celebrate(eng: MatchEngine, c: P, kind: Celebration) {
  const mates = eng.teams[c.side].filter((m) => m !== c && m.state !== 'off');
  if (kind === 'backflip') c.flipT = 1;
  else if (kind === 'slide') {
    c.fx = 'dive';
    c.vx = dirOf(c.side) * 6;
    c.slideT = 1;
  } else if (kind === 'snowangel') {
    c.fx = 'fall';
    eng.after(0.8, () => (c.fx = 'lying'));
    eng.particles.puff(c.x, 0.3, c.z, 1, 1, 1, 50, 2.5, 0.6);
  } else if (kind === 'unwrap') {
    c.fx = 'celebrate';
    eng.particles.confetti(c.x, c.z, ['#c8102e', '#1f7a3a', '#ffffff', '#ffd23f']);
  } else if (kind === 'dogpile') {
    c.fx = 'fall';
    mates
      .sort((a, b) => dist(a.x, a.z, c.x, c.z) - dist(b.x, b.z, c.x, c.z))
      .slice(0, 5)
      .forEach((m, i) =>
        eng.after(0.4 + i * 0.18, () => {
          m.tx = c.x + (Math.random() - 0.5);
          m.tz = c.z + (Math.random() - 0.5);
          m.fx = 'dive';
        }),
      );
  }
}

// ---------------------------------------------------------------- per-frame
export function funTick(eng: MatchEngine, dt: number) {
  const f = eng.fun;
  if (!f) return;
  // fliers land; flips and spins tick down
  for (const p of eng.players) {
    if (p.flyVy !== undefined) {
      p.lift = (p.lift ?? 0) + p.flyVy * dt;
      p.flyVy -= 16 * dt * gravMult(eng);
      if (p.lift <= 0) {
        p.lift = 0;
        p.flyVy = undefined;
        p.spin = 0;
        eng.particles.dust(p.x, p.z, 1.2);
      }
    }
    if (p.flipT) p.flipT = Math.max(0, p.flipT - dt * 1.4);
    if (p.spinT) p.spinT = Math.max(0, p.spinT - dt);
    if (p.slideT) {
      p.slideT = Math.max(0, p.slideT - dt);
      p.vx *= 1 - dt * 1.5;
    }
  }
  const low = document.documentElement.dataset.gfx === 'low';
  // ON FIRE: glows under the team, flame trail on the ball
  for (let i = 0; i < eng.players.length; i++) {
    const p = eng.players[i];
    const g = f.glows[i];
    if (!g) continue;
    const lit = onFire(eng, p.side) && p.state !== 'off';
    g.visible = lit && !low;
    if (lit) g.position.set(p.x, 0.25 + (p.lift ?? 0), p.z);
  }
  const b = eng.ball;
  const carrierFire = b.carrier && onFire(eng, b.carrier.side);
  if ((carrierFire || f.giant) && !low && (f.trail -= dt) <= 0) {
    f.trail = 0.03;
    const bp = eng.ballMesh.position;
    if (carrierFire) eng.particles.puff(bp.x, bp.y, bp.z, 1, 0.45 + Math.random() * 0.3, 0.1, 3, 0.8, 0.35, 2.2);
  }
  // Christmas: breath mist on the nearest players
  if (eng.cfg.snow && !low && (f.mist -= dt) <= 0) {
    f.mist = 0.5;
    const c = eng.controlled;
    if (c && c.state !== 'off') {
      const h = new THREE.Vector3();
      c.av.headPosition(h);
      eng.particles.puff(h.x + Math.cos(c.face) * 0.25, h.y - 0.05, h.z + Math.sin(c.face) * 0.25, 0.95, 0.97, 1, 3, 0.4, 0.18, 0.4);
    }
  }
  if (!f.rumble || !['play', 'ruck', 'kickoff', 'maul'].includes(eng.phase)) return;
  // power-ups: one on the pitch at a time, every ~30 s
  if (eng.time >= f.nextSpawn && f.pickups.length === 0) {
    const kinds = Object.keys(POWERS) as PowerKind[];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const x = (Math.random() - 0.5) * FIELD.tryX * 1.4;
    const z = (Math.random() - 0.5) * FIELD.halfW * 1.4;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(POWERS[kind].icon, POWERS[kind].color), transparent: true, depthWrite: false }));
    sprite.scale.set(1.6, 1.6, 1);
    eng.scene.add(sprite);
    f.pickups.push({ kind, x, z, sprite });
    f.nextSpawn = eng.time + 30;
    eng.say(`${POWERS[kind].name} on the pitch!`, 'info');
  }
  for (const pu of [...f.pickups]) {
    pu.sprite.position.set(pu.x, 1 + Math.sin(eng.time * 3) * 0.25, pu.z);
    const who = eng.players.find((p) => p.state === 'free' && dist(p.x, p.z, pu.x, pu.z) < 1.3);
    if (!who) continue;
    eng.scene.remove(pu.sprite);
    pu.sprite.material.map?.dispose();
    pu.sprite.material.dispose();
    f.pickups.splice(f.pickups.indexOf(pu), 1);
    givePower(eng, who.side, pu.kind);
  }
}

export function givePower(eng: MatchEngine, side: Side, kind: PowerKind) {
  const f = eng.fun;
  const s = f.side[side];
  f.powerups[side]++;
  if (kind === 'speed') s.speedUntil = eng.time + 8;
  if (kind === 'magnet') s.magnetUntil = eng.time + 15;
  if (kind === 'brick') s.brick = true;
  if (kind === 'rocket') s.rocket = true;
  if (kind === 'giant') {
    f.giant = true;
    eng.ballMesh.scale.setScalar(BALL_SCALE * 2.7);
  }
  audio.coin();
  eng.pop(`${POWERS[kind].icon} ${POWERS[kind].name.toUpperCase()}!`, side === 0 ? 'good' : 'bad');
}

/** what the HUD shows: your active power-ups, fire, the modifier */
export function funHud(eng: MatchEngine, side: Side) {
  const f = eng.fun;
  if (!f || (!f.rumble && !f.blitz && !f.mod)) return null;
  const s = f.side[side];
  const t = eng.time;
  const powers: string[] = [];
  if (t < s.speedUntil) powers.push(`👟 ${Math.ceil(s.speedUntil - t)}`);
  if (t < s.magnetUntil) powers.push(`🧲 ${Math.ceil(s.magnetUntil - t)}`);
  if (s.brick) powers.push('🧱');
  if (s.rocket) powers.push('🚀');
  if (f.giant) powers.push('🏉 x3');
  return { powers, fire: onFire(eng, side), oppFire: onFire(eng, other(side)), mod: f.mod, golden: goldenNow(eng), rumble: f.rumble, blitz: f.blitz };
}
