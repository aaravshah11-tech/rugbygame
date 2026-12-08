import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Kit } from '../../data/nations';
import { findBone, isLite, type AnimName, type PlayerAsset } from './assets';
import { UPPER_BODY } from './poses';
import { PassRig } from './passRig';
import { buildFor, builtGeometry, muscleStats } from './muscle';
if (import.meta.env.DEV) (window as unknown as { __muscle: unknown }).__muscle = muscleStats;
import { parsePassAnim } from '../passMotion';
import type { Sponsor } from '../../data/sponsors';
import { drawLogo, luminance as lumHex } from '../../sponsors/logo';

const SKIN_TONES = ['#f2c8a0', '#deae84', '#b97f55', '#8a5a3a', '#5c3a25'];
const HAIR = ['#1d1612', '#3a2618', '#6b4423', '#a8752f', '#d9b25c', '#2b2b2b'];
const skinMats = SKIN_TONES.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }));
const hairMats = HAIR.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
const browMats = HAIR.map((c) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.6), roughness: 1 }));
const eyeMat = new THREE.MeshStandardMaterial({ color: '#111114', roughness: 0.3 });
const bootMat = new THREE.MeshStandardMaterial({ color: '#16181d', roughness: 0.45 });
const bootCache = new Map<string, THREE.MeshStandardMaterial>();

/** average skin colour painted in the textured model's skin map: each tone is a tint relative to it */
const TEX_SKIN = new THREE.Color('#a27867');
const texCache = new Map<string, THREE.MeshStandardMaterial>();

// ---------------------------------------------------------------- rim light
/**
 * A soft rim on every player material (stronger on top), so players read against the green pitch
 * instead of looking flat. One shared uniform set: the engine can dim it for night/rain if needed.
 */
export const RIM = { uRimColor: { value: new THREE.Color('#fff2dd') }, uRimK: { value: 0.32 } };
function withRim<T extends THREE.Material>(m: T): T {
  if (m.userData.rim) return m;
  m.userData.rim = true;
  const prev = m.onBeforeCompile.bind(m);
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    Object.assign(sh.uniforms, RIM);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor; uniform float uRimK;')
      .replace(
        '#include <opaque_fragment>',
        `{ float ndv = saturate(dot(normal, normalize(vViewPosition)));
  float rim = pow(1.0 - ndv, 3.0) * (0.55 + 0.45 * saturate(normal.y + 0.4));
  outgoingLight += uRimColor * rim * uRimK * (0.35 + 0.65 * diffuseColor.rgb); }
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `${prevKey()}|rim`;
  return m;
}

/** how a player looks beyond the kit: face/hair variant, facial hair, tape, socks */
interface Look {
  /** 0 hair, 1 buzz cut, 2 shaved */
  style: number;
  /** 0 clean-shaven .. 1 full beard */
  beard: number;
  tapeThigh: boolean;
  tapeWrist: boolean;
  socksDown: boolean;
}

/**
 * Textured skin (face, hands, knees painted in) tinted to a skin tone, with the look masks (aLook)
 * painted on top: stubble/beard, a buzz-cut scalp, white tape on thighs and wrists.
 */
function texturedSkin(map: THREE.Texture, tone: number, hair: number, look: Look) {
  const beard = Math.round(look.beard * 4) / 4;
  const scalp = look.style === 1 ? 0.9 : look.style === 2 ? 0.25 : 0;
  const key = `skin|${map.uuid}|${tone}|${hair}|${beard}|${scalp}|${+look.tapeThigh}${+look.tapeWrist}`;
  let m = texCache.get(key);
  if (!m) {
    const c = new THREE.Color(SKIN_TONES[tone % SKIN_TONES.length]);
    m = new THREE.MeshStandardMaterial({ map, color: new THREE.Color(c.r / TEX_SKIN.r, c.g / TEX_SKIN.g, c.b / TEX_SKIN.b), roughness: 0.66 });
    // hair colour, darkened to sit on skin; very fair hair still shows as stubble
    const hc = new THREE.Color(HAIR[hair % HAIR.length]).multiplyScalar(0.75);
    const u = {
      uHairC: { value: hc },
      uBeard: { value: beard },
      uScalp: { value: scalp },
      uTape: { value: new THREE.Vector2(look.tapeThigh ? 1 : 0, look.tapeWrist ? 1 : 0) },
    };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aLook;\nvarying vec4 vLook;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uHairC; uniform float uBeard; uniform float uScalp; uniform vec2 uTape;\nvarying vec4 vLook;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
{ vec2 g = floor(vMapUv * 2600.0);
  float n = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
  // stubble is speckled, a beard nearly solid
  float hairy = mix(0.55 + 0.45 * n, 0.85 + 0.15 * n, smoothstep(0.5, 1.0, uBeard));
  float b = vLook.x * min(1.0, uBeard * 1.4) * hairy;
  // facial hair darkens the skin towards the hair colour (never lighter than the skin)
  vec3 fh = min(diffuseColor.rgb * 0.8, uHairC);
  diffuseColor.rgb = mix(diffuseColor.rgb, fh, clamp(b, 0.0, 0.9));
  float sc = vLook.y * uScalp * (0.55 + 0.45 * n);
  diffuseColor.rgb = mix(diffuseColor.rgb, uHairC * 0.9, clamp(sc, 0.0, 0.9));
  float tp = vLook.z > 0.8 ? uTape.x : (vLook.z > 0.3 ? uTape.y : 0.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.92, 0.88), tp * (0.92 + 0.08 * n)); }`,
        );
    };
    m.customProgramCacheKey = () => 'skinlook';
    withRim(m);
    texCache.set(key, m);
  }
  return m;
}
/** Hair cards: greyscale strands with alpha, tinted to the hair colour. */
function texturedHair(map: THREE.Texture, hair: number) {
  const key = `hair|${map.uuid}|${hair}`;
  let m = texCache.get(key);
  if (!m) {
    const c = new THREE.Color(HAIR[hair % HAIR.length]).multiplyScalar(1.7);
    m = withRim(new THREE.MeshStandardMaterial({ map, color: c, roughness: 0.85, alphaTest: 0.45, side: THREE.DoubleSide }));
    texCache.set(key, m);
  }
  return m;
}

/**
 * Socks rolled down to the ankle-top: the top of the sock (aLook.w) shows the calf in the player's
 * skin tone, then a thick fold.
 */
function rolledSocks(team: TeamKit, tone: number) {
  const key = `socks|${team.kit.socks}|${team.kit.secondary}|${tone}`;
  let m = texCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: team.kit.socks, roughness: 0.9 });
    const u = { uSkinC: { value: new THREE.Color(SKIN_TONES[tone % SKIN_TONES.length]).multiplyScalar(0.92) }, uTrim: { value: new THREE.Color(team.kit.secondary) } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aLook;\nvarying float vSock;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSock = aLook.w;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSkinC; uniform vec3 uTrim;\nvarying float vSock;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
if (vSock >= 0.0) {
  if (vSock < 0.34) diffuseColor.rgb = uSkinC;
  else if (vSock < 0.46) diffuseColor.rgb *= 0.82 + 0.18 * sin((vSock - 0.34) / 0.12 * 3.14159);
  else if (vSock > 0.5 && vSock < 0.56) diffuseColor.rgb = uTrim;
}`,
        );
    };
    m.customProgramCacheKey = () => 'socksdown';
    withRim(m);
    texCache.set(key, m);
  }
  return m;
}

/** Flat colour material whose `aTrim` vertices (collar, cuffs, sock hoops) use the second colour. */
function trimmedMaterial(main: string, trim: string, roughness: number) {
  const m = new THREE.MeshStandardMaterial({ color: main, roughness });
  const uTrim = { value: new THREE.Color(trim) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTrim = uTrim;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTrim;\nvarying float vTrim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrim = aTrim;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTrim;\nvarying float vTrim;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uTrim, step(0.5, vTrim));');
  };
  m.customProgramCacheKey = () => 'trimmed';
  return m;
}

const PATTERN_ID: Record<string, number> = { plain: 0, hoops: 1, stripes: 2, halves: 3, quarters: 4, band: 5, shoulders: 6, chevron: 7, sash: 8, zigzag: 0 };

/**
 * Shirt material with the real kit pattern drawn in the mesh's own (bind-pose) space, so hoops,
 * quarters etc. stay put on the body as it moves. Trim (collar/cuffs) still comes from aTrim.
 */
function shirtMaterial(kit: Kit, roughness: number, withTrim: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness });
  const u = {
    uPri: { value: new THREE.Color(kit.primary) },
    uSec: { value: new THREE.Color(kit.secondary) },
    uAcc: { value: new THREE.Color(kit.accent) },
    uFourth: { value: new THREE.Color(kit.fourth ?? kit.accent) },
    uTrim: { value: new THREE.Color(kit.collar ?? kit.secondary) },
    uPat: { value: PATTERN_ID[kit.pattern] ?? 0 },
    uY0: { value: 0 },
    uY1: { value: 1 },
    uXW: { value: 0.25 },
  };
  m.userData.kitUniforms = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTrim;\nvarying float vTrim;\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrim = aTrim;\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uPri; uniform vec3 uSec; uniform vec3 uAcc; uniform vec3 uFourth; uniform vec3 uTrim;
uniform float uPat; uniform float uY0; uniform float uY1; uniform float uXW;
varying float vTrim; varying vec3 vObj;
vec3 kitColor() {
  float ty = clamp((vObj.y - uY0) / max(0.0001, uY1 - uY0), 0.0, 1.0);
  float tx = clamp(vObj.x / uXW, -1.5, 1.5);
  vec3 c = uPri;
  if (uPat > 0.5 && uPat < 1.5) c = mix(uPri, uSec, step(0.5, fract(ty * 6.0)));
  else if (uPat < 2.5 && uPat > 1.5) c = mix(uPri, uSec, step(0.5, fract(tx * 2.5 + 0.25)));
  else if (uPat < 3.5 && uPat > 2.5) c = tx > 0.0 ? uSec : uPri;
  else if (uPat < 4.5 && uPat > 3.5) {
    bool r = tx > 0.0; bool up = ty > 0.62;
    c = up ? (r ? uSec : uPri) : (r ? uFourth : uAcc);
  }
  else if (uPat < 5.5 && uPat > 4.5) c = (ty > 0.5 && ty < 0.66) ? uSec : uPri;
  else if (uPat < 6.5 && uPat > 5.5) c = ty > 0.8 ? uSec : uPri;
  else if (uPat < 7.5 && uPat > 6.5) { float v = ty + abs(tx) * 0.3; c = (v > 0.64 && v < 0.76) ? uSec : uPri; }
  else if (uPat > 7.5) c = abs(ty - (0.55 + tx * 0.25)) < 0.07 ? uSec : uPri;
  return c;
}`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = kitColor();${withTrim ? '\ndiffuseColor.rgb = mix(diffuseColor.rgb, uTrim, step(0.5, vTrim));' : ''}`);
  };
  m.customProgramCacheKey = () => (withTrim ? 'kitshirt-t' : 'kitshirt');
  return m;
}

/** Fit the pattern to the shirt mesh once we know its size. */
function fitShirt(mat: THREE.Material, geo: THREE.BufferGeometry) {
  const u = (mat as THREE.MeshStandardMaterial).userData.kitUniforms;
  if (!u || u.fitted) return;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const h = bb.max.y - bb.min.y;
  // the torso: from the waist to the top of the shoulders, about a third of the arm span wide
  u.uY0.value = bb.min.y + h * 0.05;
  u.uY1.value = bb.max.y;
  u.uXW.value = Math.max(0.0001, (bb.max.x - bb.min.x) * 0.16);
  u.fitted = true;
}

export interface TeamKit {
  shirt: THREE.MeshStandardMaterial;
  panel: THREE.MeshStandardMaterial;
  shorts: THREE.MeshStandardMaterial;
  socks: THREE.MeshStandardMaterial;
  cap: THREE.MeshStandardMaterial;
  kit: Kit;
}

/** Shirt (primary + secondary collar/cuffs), shorts, socks (with secondary hoops): separate, recolourable materials. */
export function makeTeamKit(kit: Kit): TeamKit {
  const capColor = kit.caps && kit.caps !== 'none' ? kit.caps : kit.secondary === kit.primary ? '#1a1a1a' : kit.secondary;
  const pad = capTexture();
  return {
    shirt: withRim(shirtMaterial(kit, 0.85, true)),
    panel: withRim(shirtMaterial(kit, 0.85, false)),
    shorts: withRim(new THREE.MeshStandardMaterial({ color: kit.shorts, roughness: 0.7 })),
    socks: withRim(trimmedMaterial(kit.socks, kit.secondary, 0.9)),
    // padded fabric cap: panel seams and quilting in the map and the bump, not a shiny dome
    cap: withRim(new THREE.MeshStandardMaterial({ color: capColor, map: pad, bumpMap: pad, bumpScale: 1.2, roughness: 0.82 })),
    kit,
  };
}

function luminance(hex: string) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

const numberCache = new Map<string, THREE.CanvasTexture>();
function numberTexture(num: number, kit: Kit): THREE.CanvasTexture {
  const ink = Math.abs(luminance(kit.secondary) - luminance(kit.primary)) > 0.2 ? kit.secondary : luminance(kit.primary) > 0.45 ? '#101010' : '#ffffff';
  const key = `${num}-${ink}`;
  const hit = numberCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '900 96px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = g.measureText(String(num)).width;
  if (w > 116) g.font = `900 ${Math.floor((96 * 116) / w)}px "Arial Black", Arial, sans-serif`;
  g.fillStyle = ink;
  g.fillText(String(num), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  numberCache.set(key, t);
  return t;
}

let capTex: THREE.CanvasTexture | null = null;
/**
 * Scrum-cap fabric (greyscale, multiplied by the team colour): six padded panels from the crown,
 * a band round the rim, quilted stitching in each panel. Mapped on a sphere: u around, v crown to rim.
 */
function capTexture() {
  if (capTex) return capTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d6d6d6';
  g.fillRect(0, 0, 256, 128);
  // quilted padding: soft diamonds
  for (let y = 8; y < 112; y += 14)
    for (let x = 0; x < 256; x += 16) {
      const gr = g.createRadialGradient(x + 8, y + 7, 1, x + 8, y + 7, 9);
      gr.addColorStop(0, '#f2f2f2');
      gr.addColorStop(1, '#bcbcbc');
      g.fillStyle = gr;
      g.fillRect(x + 1, y + 1, 14, 12);
    }
  // panel seams (six, meeting at the crown)
  g.fillStyle = '#6e6e6e';
  for (let i = 0; i < 6; i++) g.fillRect((i * 256) / 6 - 1.5, 0, 3, 128);
  // rim band
  g.fillStyle = '#a4a4a4';
  g.fillRect(0, 108, 256, 20);
  g.fillStyle = '#707070';
  g.fillRect(0, 107, 256, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  capTex = t;
  return t;
}

/** Attach `obj` to `bone`, keeping the world transform it has right now (template space). */
function attachKeepWorld(bone: THREE.Object3D, obj: THREE.Object3D, worldPos: THREE.Vector3, worldQuat: THREE.Quaternion) {
  bone.updateWorldMatrix(true, false);
  const bq = bone.getWorldQuaternion(new THREE.Quaternion());
  const bs = bone.getWorldScale(new THREE.Vector3());
  obj.position.copy(bone.worldToLocal(worldPos.clone()));
  obj.quaternion.copy(bq.invert().multiply(worldQuat));
  obj.scale.set(1 / bs.x, 1 / bs.y, 1 / bs.z);
  bone.add(obj);
}

/**
 * Attach `obj` to `bone` at a point measured in the model's rest pose (`rest` = the bone's world matrix
 * then), so head gear sits where the measured head actually is in every pose.
 */
function attachAtRest(bone: THREE.Object3D, rest: THREE.Matrix4, obj: THREE.Object3D, point: THREE.Vector3, worldQuat = new THREE.Quaternion()) {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  rest.decompose(p, q, sc);
  obj.position.copy(point).applyMatrix4(rest.clone().invert());
  obj.quaternion.copy(q.invert().multiply(worldQuat));
  obj.scale.set(1 / sc.x, 1 / sc.y, 1 / sc.z);
  bone.add(obj);
}

const LOOPING: AnimName[] = ['idle', 'walk', 'jog', 'run', 'defend', 'bind', 'lying', 'carry', 'celebrate', 'base', 'lieFront', 'lieBack', 'lieFrontPlace', 'lieBackPlace', 'lieWrap', 'scrumCrouch', 'scrumBind', 'scrumPush', 'ruckBind', 'jackal', 'maulBind', 'maulCarry', 'callBall', 'lineoutJump', 'lift', 'liftDip'];
/** Bones an upper-body layer may drive (the legs and hips keep the base motion). */
const UPPER_KEYS = ['Spine', 'Chest', 'Neck', 'Head', 'LArm', 'LForeArm', 'LHand', 'RArm', 'RForeArm', 'RHand'];
/** How a carrier holds the ball: tucked in one arm or in two hands. */
export type CarryMode = 'R' | 'L' | 'two' | null;

/** A clip sampled by hand and laid over the mixer's result for a few bones (a true override, not a blend). */
interface Layer {
  name: AnimName;
  bones: THREE.Object3D[];
  interps: THREE.Interpolant[];
  dur: number;
  t: number;
  ts: number;
  w: number;
  target: number;
  fade: number;
  loop: boolean;
}

export interface AvatarOptions {
  num: number;
  forward: boolean;
  skin: number;
  hair: number;
  scrumCap: boolean;
  /** body size multiplier (taller and broader) */
  size?: number;
  /** seed for face/hair style, facial hair, tape and socks (defaults from num/skin/hair) */
  look?: number;
  /** kit sponsors: front of shirt, kit maker (chest + shorts), sleeve, back. detail: how many to show */
  logos?: { front?: Sponsor; kit?: Sponsor; sleeve?: Sponsor; back?: Sponsor; detail: 'low' | 'medium' | 'high' };
}

// ---------------------------------------------------------------- kit logo decals
const kitTexCache = new Map<string, THREE.CanvasTexture>();
function kitTex(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const hit = kitTexCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  kitTexCache.set(key, t);
  return t;
}
const decalMat = (map: THREE.Texture) =>
  new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.3, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
/** logos on a shirt read best in the light version on dark kits and the dark one on light kits */
const kitVariant = (shirt: string) => (lumHex(shirt) < 0.45 ? 'onDark' : 'onLight');

export class Avatar {
  readonly root = new THREE.Group();
  private inner: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<AnimName, THREE.AnimationAction>();
  private meshes: THREE.Mesh[] = [];
  private base: AnimName | null = null;
  private oneShot: AnimName | null = null;
  private oneShotLeft = 0;
  private hand: THREE.Object3D | null;
  private lhand: THREE.Object3D | null;
  private foot: THREE.Object3D | null;
  private legs: (readonly [THREE.Object3D | null, THREE.Object3D | null])[] = [];
  private head: THREE.Object3D | null;
  private upperBones = new Map<string, THREE.Object3D>();
  private clips = new Map<AnimName, THREE.AnimationClip>();
  private upper: Layer | null = null;
  private carryLayer: Layer | null = null;
  private carry: CarryMode = null;
  private tq = new THREE.Quaternion();
  /** full-detail and far-away parts (models without Lite_* parts have no far-away set) */
  private full: THREE.Mesh[] = [];
  private lite: THREE.Mesh[] = [];
  private far = false;
  /** procedural two-handed pass and catch (upper body, over the legs) */
  private rig: PassRig | null = null;
  readonly look: Look;
  readonly height: number;

  constructor(asset: PlayerAsset, team: TeamKit, o: AvatarOptions) {
    this.inner = cloneSkinned(asset.scene);
    this.inner.updateMatrixWorld(true);
    const H = asset.height;

    // Look: 3 face/hair styles per skin tone, facial hair on some, tape on forwards, socks down on some
    const seed = Math.abs(o.look ?? o.num * 2654435761 + o.hair * 97 + o.skin * 13) >>> 0;
    const pick = (k: number, n: number) => Math.floor(seed / k) % n;
    const look: Look = {
      style: o.scrumCap ? 1 : pick(1, 3),
      beard: [0, 0, 0.35, 0.5, 1][pick(3, 5)],
      tapeThigh: o.forward && pick(15, 3) !== 0,
      tapeWrist: (o.forward && pick(45, 2) === 0) || pick(45, 6) === 0,
      socksDown: !o.forward ? pick(90, 3) === 0 : pick(90, 8) === 0,
    };
    this.look = look;
    const build = buildFor(o.num, o.forward, o.size ?? 1);

    // Materials by part name: every part is a separate, recolourable material.
    this.inner.traverse((obj) => {
      const m = obj as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      const orig = m.material as THREE.MeshStandardMaterial;
      const name = orig.name.toLowerCase();
      let mat: THREE.Material | THREE.Material[];
      const skin = asset.textured && orig.map && name === 'skin' ? texturedSkin(orig.map, o.skin, o.hair, look) : skinMats[o.skin % skinMats.length];
      const socks = look.socksDown && asset.textured ? rolledSocks(team, o.skin) : team.socks;
      if (name === 'pants' && m.userData.legSplit) mat = [team.shorts, skin, socks];
      else if (name === 'shirt') {
        mat = team.shirt;
        fitShirt(team.shirt, m.geometry);
      } else if (name === 'shirt2') {
        mat = team.panel;
        fitShirt(team.panel, m.geometry);
      }
      else if (name === 'pants' || name === 'shorts') mat = team.shorts;
      else if (name.startsWith('sock')) mat = socks;
      else if (name.startsWith('shoe')) mat = team.kit.boots ? (bootCache.get(team.kit.boots) ?? bootCache.set(team.kit.boots, new THREE.MeshStandardMaterial({ color: team.kit.boots, roughness: 0.4 })).get(team.kit.boots)!) : bootMat;
      else if (name.startsWith('hair')) mat = asset.textured && orig.map ? texturedHair(orig.map, o.hair) : hairMats[o.hair % hairMats.length];
      else if (name.startsWith('eye')) mat = eyeMat;
      else mat = skin;
      m.material = mat;
      m.castShadow = false;
      m.frustumCulled = false;
      // under a scrum cap, and with a buzz cut or shaved head, no hair cards
      if (name.startsWith('hair') && (o.scrumCap || (asset.textured && look.style !== 0))) m.userData.hidden = true;
      // per-body-part muscle for this player's build (shared, cached geometry)
      if (asset.textured) m.geometry = builtGeometry(m.geometry, build);
      (isLite(m) ? this.lite : this.full).push(m);
      m.visible = !m.userData.hidden && !isLite(m);
      this.meshes.push(m);
    });

    const head = findBone(this.inner, 'Head');
    const chest = findBone(this.inner, 'Chest') ?? findBone(this.inner, 'Spine');
    this.head = head;
    this.hand = findBone(this.inner, 'RHand');
    this.lhand = findBone(this.inner, 'LHand');
    this.foot = findBone(this.inner, 'RFoot');
    this.legs = (['L', 'R'] as const).map((k) => [findBone(this.inner, `${k}UpLeg`), findBone(this.inner, `${k}Leg`)] as const);
    for (const k of UPPER_KEYS) {
      const b = findBone(this.inner, k);
      if (b) this.upperBones.set(b.name, b);
    }

    // Shirt number: a clean decal on the back, riding on the chest bone.
    if (chest) {
      const size = H * 0.14;
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshStandardMaterial({ map: numberTexture(o.num, team.kit), transparent: true, alphaTest: 0.35, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 }),
      );
      attachKeepWorld(chest, decal, new THREE.Vector3(0, asset.backY, asset.backZ - H * 0.05), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      this.meshes.push(decal);
    }

    // Kit sponsors: one chest decal (shirt sponsor + kit maker), back sponsor, sleeve, shorts.
    const L = o.logos;
    if (L && chest) {
      const v = kitVariant(team.kit.primary);
      const add = (bone: THREE.Object3D | null, map: THREE.Texture, w: number, h: number, pos: THREE.Vector3, yaw: number) => {
        if (!bone) return;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), decalMat(map));
        attachKeepWorld(bone, m, pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
        this.meshes.push(m);
      };
      if (L.front || L.kit) {
        const key = `chest|${L.front?.id}|${L.kit?.id}|${v}`;
        const map = kitTex(key, 512, 320, (g) => {
          // kit maker small on the wearer's right chest (viewer's left), sponsor big across the middle
          if (L.kit) drawLogo(g, L.kit, v, 40, 10, 150, 70, 0.08);
          if (L.front) drawLogo(g, L.front, v, 20, 110, 472, 180, 0.06);
        });
        add(chest, map, H * 0.2, H * 0.125, new THREE.Vector3(0, asset.backY + H * 0.005, asset.frontZ + H * 0.02), 0);
      }
      if (L.back && L.detail !== 'low') {
        const map = kitTex(`back|${L.back.id}|${v}`, 512, 128, (g) => drawLogo(g, L.back!, v, 0, 0, 512, 128, 0.08));
        add(chest, map, H * 0.17, H * 0.042, new THREE.Vector3(0, asset.backY + H * 0.1, asset.backZ - H * 0.05), Math.PI);
      }
      if (L.detail === 'high') {
        const armKey = asset.sleeve.x > 0 ? 'LArm' : 'RArm';
        const arm = findBone(this.inner, armKey) ?? findBone(this.inner, armKey === 'LArm' ? 'RArm' : 'LArm');
        const sl = L.sleeve ?? L.kit;
        if (sl && arm) {
          const map = kitTex(`sleeve|${sl.id}|${v}`, 256, 160, (g) => drawLogo(g, sl, v, 0, 0, 256, 160, 0.06));
          add(arm, map, H * 0.07, H * 0.044, new THREE.Vector3(asset.sleeve.x + H * 0.006, asset.sleeve.y, asset.sleeve.z), Math.PI / 2);
        }
        const shortsV = kitVariant(team.kit.shorts);
        const legKey = asset.shorts.x > 0 ? 'LUpLeg' : 'RUpLeg';
        const leg = findBone(this.inner, legKey);
        if (L.kit && leg) {
          const map = kitTex(`shorts|${L.kit.id}|${shortsV}`, 256, 128, (g) => drawLogo(g, L.kit!, shortsV, 0, 0, 256, 128, 0.06));
          add(leg, map, H * 0.05, H * 0.025, new THREE.Vector3(asset.shorts.x, asset.shorts.y, asset.shorts.z + H * 0.008), 0);
        }
      }
    }

    if (head) {
      const r = asset.headRadius;
      // Eyebrows above each eye.
      for (const eye of asset.eyes) {
        const brow = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, r * 0.08, r * 0.1), browMats[o.hair % browMats.length]);
        const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (eye.x > 0 ? -1 : 1) * 0.12);
        attachAtRest(head, asset.headRest, brow, new THREE.Vector3(eye.x * 0.92, eye.y + r * 0.22, eye.z + r * 0.02), tilt);
        this.meshes.push(brow);
      }
      // Scrum cap: tight padded fabric sized to the skull (headRadius includes the hair), sitting low
      // with small thin ear guards and a chin strap.
      if (o.scrumCap) {
        const sk = asset.skull;
        const pad = Math.max(sk.rx, sk.rz) * 0.07; // padding thickness
        const cap = new THREE.Group();
        // a unit dome down to just above the eyes at the front, lower at the back (tilted)
        const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), team.cap);
        shell.scale.set(sk.rx + pad, sk.ry + pad * 0.6, sk.rz + pad * 1.4);
        shell.rotation.x = -0.22;
        shell.position.set(0, sk.ry * 0.12, sk.rz * 0.01);
        cap.add(shell);
        for (const s of [-1, 1]) {
          // small, thin ear guards over the ears
          const ear = new THREE.Mesh(new THREE.CylinderGeometry(sk.ry * 0.33, sk.ry * 0.36, pad * 0.9, 16), team.cap);
          ear.rotation.z = (s * Math.PI) / 2;
          ear.scale.set(1, 1, 1.15);
          ear.position.set(s * (sk.rx + pad * 0.9), -sk.ry * 0.3, -sk.rz * 0.1);
          cap.add(ear);
        }
        // thin chin strap from guard to guard under the jaw
        const strap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 5, 20, Math.PI), team.cap);
        strap.rotation.set(0.25, 0, Math.PI);
        strap.scale.set(sk.rx + pad * 0.4, sk.ry * 0.62, sk.rx);
        strap.position.set(0, -sk.ry * 0.3, -sk.rz * 0.08);
        cap.add(strap);
        attachAtRest(head, asset.headRest, cap, sk.c);
        cap.traverse((c) => (c as THREE.Mesh).isMesh && this.meshes.push(c as THREE.Mesh));
      }
    }

    // Athletic proportions: broad shoulders (wider frame for bigger builds); on the stylised model a
    // big head + hands. Heads get a slightly different shape per player (face variety).
    const headK = asset.textured ? 1.0 : 1.12;
    const handK = asset.textured ? 1.04 : 1.18;
    if (head) {
      head.scale.multiplyScalar(headK);
      if (asset.textured) head.scale.multiply(new THREE.Vector3(1 + (pick(7, 5) - 2) * 0.012, 1 + (pick(11, 5) - 2) * 0.01, 1 + (pick(13, 5) - 2) * 0.01));
    }
    findBone(this.inner, 'LHand')?.scale.multiplyScalar(handK);
    findBone(this.inner, 'RHand')?.scale.multiplyScalar(handK);
    const frame = !asset.textured ? 0.022 : o.forward ? (o.num <= 5 ? 0.03 : 0.027) : o.num === 9 ? 0.015 : 0.021;
    for (const key of ['LShoulder', 'RShoulder']) {
      const b = findBone(this.inner, key);
      if (!b?.parent) continue;
      const wp = b.getWorldPosition(new THREE.Vector3());
      wp.x += Math.sign(wp.x || (key === 'LShoulder' ? 1 : -1)) * H * frame;
      b.position.copy(b.parent.worldToLocal(wp));
    }

    const size = o.size ?? 1;
    const targetH = (o.forward ? (o.num === 4 || o.num === 5 ? 1.98 : o.num <= 3 ? 1.84 : 1.9) : o.num === 9 ? 1.75 : 1.83) * size;
    const s = targetH / (H * 1.02);
    this.height = targetH;
    if (asset.textured) this.inner.scale.setScalar(s); // the build is in the mesh (muscle), not a stretch
    else {
      // stylised model: stockier by stretching
      const bulk = (o.forward ? 1.15 : 1) * 1.08 * (1 + (size - 1) * 1.6);
      this.inner.scale.set(s * bulk, s, s * bulk);
    }
    this.inner.rotation.y = Math.PI / 2; // model faces +Z; the game's local forward is +X
    this.root.add(this.inner);

    this.mixer = new THREE.AnimationMixer(this.inner);
    for (const [name, clip] of asset.clips) {
      this.clips.set(name, clip);
      const a = this.mixer.clipAction(clip);
      if (!LOOPING.includes(name)) {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      this.actions.set(name, a);
    }
    this.setBase('idle', 1);
    this.mixer.update(Math.random() * 2);
    const rig = new PassRig(this.inner, H);
    if (rig.ok) this.rig = rig;
  }

  /** where the ball is going (world), while this player is passing */
  setPassAim(world: THREE.Vector3 | null) {
    this.rig?.setAim(world);
  }
  /** lock the pass motion to the engine's release: seconds since PASS */
  syncPass(t: number) {
    this.rig?.syncClock(t);
  }
  /** incoming pass: the ball (world) and seconds until it arrives; null when caught or gone */
  setReach(ball: THREE.Vector3 | null, eta = 0) {
    this.rig?.setReach(ball, eta);
  }
  /** tackles / jackal: both hands to two points (world) */
  setWrap(a: THREE.Vector3 | null, b?: THREE.Vector3, w = 1) {
    this.rig?.setWrap(a, b ?? a, w);
  }
  thighs(l: THREE.Vector3, r: THREE.Vector3) {
    const [L, R] = this.legs;
    if (!L?.[0] || !L[1] || !R?.[0] || !R[1]) return false;
    L[0].getWorldPosition(l).lerp(L[1].getWorldPosition(this.tmpL), 0.45);
    R[0].getWorldPosition(r).lerp(R[1].getWorldPosition(this.tmpL), 0.45);
    return true;
  }
  get hasPassRig() {
    return !!this.rig;
  }

  private fadeTo(next: THREE.AnimationAction, dur: number, syncFrom?: THREE.AnimationAction | null) {
    // Walk <-> run keep the same point in the stride so the legs don't snap.
    const phase = syncFrom && syncFrom.isRunning() ? (syncFrom.time / syncFrom.getClip().duration) % 1 : null;
    for (const a of this.actions.values()) if (a !== next && a.isRunning()) a.fadeOut(dur);
    next.reset().setEffectiveTimeScale(next.timeScale).setEffectiveWeight(1).fadeIn(dur).play();
    if (phase !== null) next.time = phase * next.getClip().duration;
  }

  /** Continuous motion (idle/walk/run/bind/lying/celebrate); crossfades 0.2s. */
  setBase(name: AnimName, timeScale = 1) {
    const a = this.actions.get(name) ?? this.actions.get('idle');
    if (!a) return;
    a.timeScale = timeScale;
    if (this.base === name) {
      a.setEffectiveTimeScale(timeScale);
      return;
    }
    const prev = this.base;
    this.base = name;
    const gait = (n: AnimName | null) => n === 'walk' || n === 'jog' || n === 'run';
    if (!this.oneShot) this.fadeTo(a, gait(prev) && gait(name) ? 0.3 : 0.22, gait(prev) && gait(name) && prev ? this.actions.get(prev) : null);
  }

  /** One-off action (pass, kick, tackle…), returning to the base motion afterwards. */
  trigger(name: AnimName, timeScale = 1, opts?: { fade?: number; from?: number }) {
    // a pass: procedural, upper body only, the legs keep running
    const pp = parsePassAnim(name);
    if (pp && this.rig) {
      this.rig.startPass(pp.kind, pp.toLeft);
      if (this.upper) this.upper.target = 0;
      return;
    }
    if ((UPPER_BODY as readonly string[]).includes(name)) return this.triggerUpper(name, timeScale, opts?.from);
    this.rig?.cancel(); // a full-body action (tackle, fall…) takes over
    const a = this.actions.get(name);
    if (!a) return;
    a.timeScale = timeScale;
    this.oneShot = name;
    const from = opts?.from ?? 0;
    this.oneShotLeft = (a.getClip().duration - from) / timeScale;
    this.fadeTo(a, opts?.fade ?? 0.15);
    a.time = from;
    if (this.upper) this.upper.target = 0; // a full-body action takes the arms too
  }

  private makeLayer(name: AnimName, loop: boolean): Layer | null {
    const clip = this.clips.get(name);
    if (!clip) return null;
    const bones: THREE.Object3D[] = [];
    const interps: THREE.Interpolant[] = [];
    for (const tr of clip.tracks) {
      if (!tr.name.endsWith('.quaternion')) continue;
      const bone = this.upperBones.get(tr.name.slice(0, -'.quaternion'.length));
      if (!bone) continue;
      bones.push(bone);
      interps.push(tr.createInterpolant());
    }
    return { name, bones, interps, dur: clip.duration, t: 0, ts: 1, w: 0, target: 1, fade: 0.1, loop };
  }

  /** Upper-body action (pass, catch…) over whatever the legs are doing. */
  triggerUpper(name: AnimName, timeScale = 1, from = 0) {
    const l = this.makeLayer(name, name === 'callBall');
    if (!l) return;
    l.ts = timeScale;
    l.t = from;
    // carry on from the arms' current pose: start part-way in if a layer was already showing
    if (this.upper && this.upper.w > 0.3) l.w = 0.35;
    this.upper = l;
  }
  /** Hold the ball tucked (R / L) or in two hands; null = arms free. */
  setCarry(mode: CarryMode) {
    if (mode === this.carry) return;
    this.carry = mode;
    if (!mode) {
      if (this.carryLayer) this.carryLayer.target = 0;
      return;
    }
    const l = this.makeLayer(mode === 'two' ? 'carry2' : mode === 'L' ? 'carryL' : 'carryR', true);
    if (!l) return;
    l.fade = 0.18;
    l.w = this.carryLayer ? Math.min(0.6, this.carryLayer.w) : 0;
    this.carryLayer = l;
  }
  /** Stop any arm layer at once (e.g. a full-body clip at kick-off). */
  clearUpper() {
    if (this.upper) this.upper.target = 0;
  }

  private applyLayer(l: Layer, dt: number) {
    l.t += dt * l.ts;
    if (!l.loop && l.t >= l.dur - l.fade) l.target = 0;
    const rate = dt / Math.max(0.01, l.fade);
    l.w = l.target > l.w ? Math.min(l.target, l.w + rate) : Math.max(l.target, l.w - rate);
    if (l.w <= 0) return false;
    const time = l.loop ? l.t % l.dur : Math.min(l.t, l.dur);
    // smoothstep the weight so the arms ease in and out
    const w = l.w * l.w * (3 - 2 * l.w);
    for (let i = 0; i < l.bones.length; i++) {
      const v = l.interps[i].evaluate(time);
      this.tq.set(v[0], v[1], v[2], v[3]);
      l.bones[i].quaternion.slerp(this.tq, w);
    }
    return true;
  }

  get busy() {
    return this.oneShot;
  }

  update(dt: number) {
    if (this.oneShot) {
      this.oneShotLeft -= dt;
      if (this.oneShotLeft <= 0.1) {
        this.oneShot = null;
        const b = this.base ? this.actions.get(this.base) : null;
        if (b) this.fadeTo(b, 0.2);
      }
    }
    this.mixer.update(dt);
    if (this.carryLayer) {
      // the carry hold gives way to full-body actions (tackles, kicks, falls)
      this.carryLayer.target = this.carry && !this.oneShot ? 1 : 0;
      if (!this.applyLayer(this.carryLayer, dt) && !this.carry) this.carryLayer = null;
    }
    if (this.upper && !this.applyLayer(this.upper, dt)) this.upper = null;
    this.rig?.update(dt);
  }

  /** Where the ball sits when this player holds it. */
  ballAnchor(out: THREE.Vector3) {
    // passing: between the palms until the release; just caught: in both hands for a moment
    if (this.rig?.holding && this.rig.passing) return out.copy(this.rig.ballWorld);
    if (this.rig?.reaching) return out.copy(this.rig.handsWorld);
    const two = this.carry === 'two' || (this.upper !== null && this.upper.w > 0.4);
    if (two && this.hand && this.lhand) {
      this.hand.getWorldPosition(out);
      const l = this.lhand.getWorldPosition(this.tmpL);
      return out.add(l).multiplyScalar(0.5);
    }
    if (this.carry === 'L' && this.lhand) return this.lhand.getWorldPosition(out);
    return this.handPosition(out);
  }
  private tmpL = new THREE.Vector3();
  /** Kicking foot (right). */
  footPosition(out: THREE.Vector3) {
    if (this.foot) return this.foot.getWorldPosition(out);
    return out.copy(this.root.position).setY(0.2);
  }

  /** Dev tool: swap in a clip built live (pose tuning). */
  devSetClip(name: AnimName, clip: THREE.AnimationClip) {
    const old = this.actions.get(name);
    if (old) {
      old.stop();
      this.mixer.uncacheAction(old.getClip());
    }
    this.actions.set(name, this.mixer.clipAction(clip));
  }

  /** Dev tool: freeze on one clip at time t (pose tuning). */
  debugPose(name: AnimName, t: number) {
    this.mixer.stopAllAction();
    this.oneShot = null;
    this.base = null;
    const a = this.actions.get(name);
    if (!a) return;
    a.reset().setEffectiveWeight(1).play();
    a.time = t;
    this.mixer.update(0);
  }

  /**
   * Far-away detail: when the player is under ~150 px tall on screen, draw the light version (a third
   * of the triangles). `pxPerMetre` = viewport height in device pixels / (2 tan(fov / 2)).
   */
  updateDetail(camera: THREE.Camera, pxPerMetre: number) {
    if (!this.lite.length) return;
    const d = Math.max(0.1, camera.position.distanceTo(this.root.position));
    const px = (this.height * pxPerMetre) / d;
    const far = this.far ? px < 170 : px < 150;
    if (far === this.far) return;
    this.far = far;
    for (const m of this.full) m.visible = !far && !m.userData.hidden;
    for (const m of this.lite) m.visible = far && !m.userData.hidden;
  }

  setShadow(cast: boolean) {
    for (const m of this.meshes) m.castShadow = cast;
  }

  handPosition(out: THREE.Vector3) {
    if (this.hand) return this.hand.getWorldPosition(out);
    return out.copy(this.root.position).setY(1.1);
  }

  /** Big Head mode */
  setHeadScale(k: number) {
    const head = findBone(this.inner, 'Head');
    if (head) head.scale.setScalar(k);
  }
  headPosition(out: THREE.Vector3) {
    if (this.head) return this.head.getWorldPosition(out).setY(this.root.position.y + this.height);
    return out.copy(this.root.position).setY(this.height);
  }
}
