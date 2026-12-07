/**
 * Mixamo animations. FBX files ("Without Skin", 30 fps) live in public/models/anims/ and
 * public/models/anims/manifest.json maps game animation names to them:
 *
 *   "idle": "idle.fbx"                                   whole file
 *   "punt": { "file": "drop_kick.fbx", "from": 1.55, "to": 2.9, "release": 0.55 }   a slice of it;
 *            "release" = when the ball leaves the hand / boot (seconds into the slice)
 *   "hitSideL": { "file": "fall_roll.fbx", "mirror": true, ... }  left/right swapped
 *   "tackleFront": { "compose": "shoulderTackle", "run": "sprint.fbx", "dive": "tackle.fbx", ... }
 *
 * Each clip is retargeted by bone name onto the player model (rotations are taken relative to each
 * rig's T-pose, so different bone axes don't matter). Only the hips' height is kept from the root
 * motion: travel across the ground is the engine's job. Anything not listed keeps its procedural
 * version, and no manifest = nothing is loaded.
 *
 * Phones shouldn't download and unpack 13 MB of FBX every match: `npm run bake-anims` bakes every file
 * once into anims.json + anims.bin (a few hundred KB). When that pack is there the FBX files are never
 * fetched; a file missing from the pack is still loaded from its FBX.
 */
import * as THREE from 'three';
import { ClipBuilder, findBone, measureGaits, type AnimName, type KeyPose, type PlayerAsset } from './assets';
import { RELEASE_AT } from './poses';

const KEYS = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LArm', 'LForeArm', 'LHand', 'RArm', 'RForeArm', 'RHand', 'LUpLeg', 'LLeg', 'RUpLeg', 'RLeg'];
const DIR = './models/anims/';
const FPS = 30;

type Slice = { file: string; from?: number; to?: number; mirror?: boolean; release?: number; speed?: number };
type Compose = { compose: 'shoulderTackle'; run: string; dive: string; runFrom?: number; runTo?: number; diveFrom?: number; diveTo?: number; blend?: number };
type Spec = string | Slice | Compose;

/** a file baked to 30 fps: model-space bone deltas + hips height per frame */
interface Baked {
  dy: number[];
  q: Map<string, THREE.Quaternion>[];
}

/** Pack written by scripts/bake-anims.cjs: per file, frames of [dy, then x,y,z,w per key] as int16. */
interface PackIndex {
  fps: number;
  files: Record<string, { keys: string[]; frames: number; offset: number }>;
}
const DY_SCALE = 10000;
const Q_SCALE = 32767;

/** Bake one FBX into frames of hips height (as a fraction of the source's standing hip height) and
 * model-space bone deltas from its T-pose. Independent of the player model, so it can be done offline. */
async function bakeFBX(loader: { loadAsync(url: string): Promise<THREE.Group> }, file: string) {
  const src = await loader.loadAsync(DIR + file);
  const clip = src.animations[0];
  if (!clip) return null;
  src.updateMatrixWorld(true);
  const rootInv = src.getWorldQuaternion(new THREE.Quaternion()).invert();
  const bones = new Map<string, { bone: THREE.Object3D; local: THREE.Quaternion; world: THREE.Quaternion }>();
  for (const k of KEYS) {
    const b = findBone(src, k);
    if (b) bones.set(k, { bone: b, local: b.quaternion.clone(), world: b.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootInv) });
  }
  const sHips = bones.get('Hips')?.bone;
  if (!sHips || bones.size < 10) {
    console.warn(`${file}: bones not recognised, skipped`);
    return null;
  }
  const sHipY = sHips.getWorldPosition(new THREE.Vector3()).y || 1;
  const mixer = new THREE.AnimationMixer(src);
  mixer.clipAction(clip).play();
  const out: Baked = { dy: [], q: [] };
  const n = Math.max(2, Math.ceil(clip.duration * FPS) + 1);
  const wp = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    mixer.setTime(Math.min(clip.duration, i / FPS));
    src.updateMatrixWorld(true);
    const m = new Map<string, THREE.Quaternion>();
    for (const [k, b] of bones) {
      // delta from the source T-pose, expressed in model space: R = Ws (Ls^-1 q) Ws^-1
      const d = b.local.clone().invert().multiply(b.bone.quaternion);
      m.set(k, b.world.clone().multiply(d).multiply(b.world.clone().invert()));
    }
    out.dy.push((sHips.getWorldPosition(wp).y - sHipY) / sHipY);
    out.q.push(m);
  }
  mixer.stopAllAction();
  return out;
}

/** Dev / build tool: bake every file the manifest uses into the pack format (see scripts/bake-anims.cjs). */
export async function bakePack(): Promise<{ index: PackIndex; data: number[] }> {
  const manifest = (await (await fetch(`${DIR}manifest.json`, { cache: 'no-cache' })).json()) as Record<string, Spec>;
  const files = new Set<string>();
  for (const [k, spec] of Object.entries(manifest)) {
    if (k.startsWith('_')) continue;
    if (typeof spec === 'string') files.add(spec);
    else if ('compose' in spec) files.add(spec.run).add(spec.dive);
    else files.add(spec.file);
  }
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  const loader = new FBXLoader();
  const index: PackIndex = { fps: FPS, files: {} };
  const data: number[] = [];
  for (const file of [...files].sort()) {
    const b = await bakeFBX(loader, file);
    if (!b) continue;
    const keys = KEYS.filter((k) => b.q[0].has(k));
    index.files[file] = { keys, frames: b.q.length, offset: data.length };
    b.q.forEach((m, i) => {
      data.push(Math.round(b.dy[i] * DY_SCALE));
      for (const k of keys) {
        const q = m.get(k)!.normalize();
        data.push(Math.round(q.x * Q_SCALE), Math.round(q.y * Q_SCALE), Math.round(q.z * Q_SCALE), Math.round(q.w * Q_SCALE));
      }
    });
  }
  return { index, data };
}

function fromPack(pack: { index: PackIndex; data: Int16Array }, file: string): Baked | null {
  const f = pack.index.files[file];
  if (!f) return null;
  const out: Baked = { dy: [], q: [] };
  let o = f.offset;
  const d = pack.data;
  for (let i = 0; i < f.frames; i++) {
    out.dy.push(d[o++] / DY_SCALE);
    const m = new Map<string, THREE.Quaternion>();
    for (const k of f.keys) {
      m.set(k, new THREE.Quaternion(d[o] / Q_SCALE, d[o + 1] / Q_SCALE, d[o + 2] / Q_SCALE, d[o + 3] / Q_SCALE).normalize());
      o += 4;
    }
    out.q.push(m);
  }
  return out;
}

/** a real file, not a single-page host's index.html for a missing one */
async function fetchReal(url: string, type: string) {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok || (res.headers.get('content-type') ?? '').includes('html')) return null;
    if (type === 'json' && !(res.headers.get('content-type') ?? '').includes('json')) return null;
    return res;
  } catch {
    return null;
  }
}

const MIRROR_KEY = (k: string) => (k.startsWith('L') && k !== 'LHand' ? 'R' + k.slice(1) : k.startsWith('R') && k !== 'RHand' ? 'L' + k.slice(1) : k === 'LHand' ? 'RHand' : k === 'RHand' ? 'LHand' : k);

/** Reflect across the body's left/right plane: swap sides and flip the rotation (x, -y, -z, w). */
function mirrorFrame(m: Map<string, THREE.Quaternion>) {
  const out = new Map<string, THREE.Quaternion>();
  for (const [k, q] of m) out.set(MIRROR_KEY(k), new THREE.Quaternion(q.x, -q.y, -q.z, q.w));
  return out;
}

function slice(b: Baked, from = 0, to = Infinity): Baked {
  const a = Math.max(0, Math.round(from * FPS));
  const z = Math.min(b.q.length, Math.round(to * FPS) + 1);
  return { dy: b.dy.slice(a, z), q: b.q.slice(a, z) };
}

/**
 * Front-on shoulder tackle (there isn't one on Mixamo): a few running strides blend into the
 * diving tackle, with the upper body turned so the lead shoulder drives in and the head goes to
 * the side, then down to the ground together with the carrier (the engine lines the two bodies up
 * at contact: see shapeTackle).
 */
function shoulderTackle(run: Baked, dive: Baked, blendSec: number): Baked {
  const out: Baked = { dy: [], q: [] };
  const nb = Math.max(1, Math.round(blendSec * FPS));
  const runN = run.q.length;
  const total = runN + dive.q.length - nb;
  const tmp = new THREE.Quaternion();
  for (let i = 0; i < total; i++) {
    const ri = Math.min(i, runN - 1);
    const di = Math.max(0, i - (runN - nb));
    const w = THREE.MathUtils.smoothstep(i, runN - nb, runN);
    const m = new Map<string, THREE.Quaternion>();
    for (const k of KEYS) {
      const a = run.q[ri].get(k);
      const b = dive.q[Math.min(di, dive.q.length - 1)].get(k);
      if (a && b) m.set(k, a.clone().slerp(b, w));
      else if (a || b) m.set(k, (a ?? b)!.clone());
    }
    // the hit: lead (right) shoulder forward, chest dipped, head tucked to the left of the carrier
    const hit = Math.sin(THREE.MathUtils.clamp((i - (runN - nb)) / (nb + 8), 0, 1) * Math.PI);
    if (hit > 0) {
      const chest = m.get('Chest');
      if (chest) chest.premultiply(tmp.setFromEuler(new THREE.Euler(0.35 * hit, -0.45 * hit, 0)));
      const head = m.get('Head');
      if (head) head.premultiply(tmp.setFromEuler(new THREE.Euler(0, 0.5 * hit, 0.2 * hit)));
      // arms wrap: both arms come forward and in around the carrier's hips
      for (const [k, s] of [['RArm', 1], ['LArm', -1]] as const) {
        const q = m.get(k);
        if (q) q.premultiply(tmp.setFromEuler(new THREE.Euler(-0.5 * hit, 0.25 * s * hit, 0)));
      }
    }
    out.q.push(m);
    out.dy.push(THREE.MathUtils.lerp(run.dy[ri] ?? 0, dive.dy[Math.min(di, dive.dy.length - 1)] ?? 0, w));
  }
  return out;
}

export async function loadExtraClips(asset: PlayerAsset): Promise<void> {
  // dev: ?noanims shows the built-in procedural clips (before / after comparisons)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('noanims')) return;
  let manifest: Record<string, Spec>;
  try {
    const res = await fetch(`${DIR}manifest.json`, { cache: 'no-cache' });
    // a single-page host answers missing files with index.html: only accept real JSON
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return;
    manifest = (await res.json()) as Record<string, Spec>;
  } catch {
    return;
  }
  const entries = Object.entries(manifest).filter(([k]) => !k.startsWith('_'));
  if (!entries.length) return;
  // the pre-baked pack, if there is one (anims.json + anims.bin)
  let pack: { index: PackIndex; data: Int16Array } | null = null;
  if (!(import.meta.env.DEV && new URLSearchParams(location.search).has('fbxanims'))) {
    const [ri, rb] = await Promise.all([fetchReal(`${DIR}anims.json`, 'json'), fetchReal(`${DIR}anims.bin`, 'bin')]);
    if (ri && rb) {
      try {
        pack = { index: (await ri.json()) as PackIndex, data: new Int16Array(await rb.arrayBuffer()) };
        if (pack.index.fps !== FPS) pack = null;
      } catch {
        pack = null;
      }
    }
  }
  let fbx: { loadAsync(url: string): Promise<THREE.Group> } | null = null;
  const fbxLoader = async () => {
    if (!fbx) {
      const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
      fbx = new FBXLoader();
    }
    return fbx;
  };

  // Template in its bind (T) pose: Mixamo deltas are measured from T-pose too.
  let skinned: THREE.SkinnedMesh | null = null;
  asset.scene.traverse((o) => {
    if (!skinned && (o as THREE.SkinnedMesh).isSkinnedMesh) skinned = o as THREE.SkinnedMesh;
  });
  if (!skinned) return;
  // pose() rebuilds the bones from the bind matrices, scale included: keep the model's own bone
  // scales (otherwise every player cloned afterwards comes out shrunk) and put everything back after
  const sk = (skinned as THREE.SkinnedMesh).skeleton;
  const saved = sk.bones.map((b) => [b.position.clone(), b.quaternion.clone(), b.scale.clone()] as const);
  sk.pose();
  sk.bones.forEach((b, i) => b.scale.copy(saved[i][2]));
  // root bones keep the rest transform from the file (pose() ignores the armature node above them)
  if (asset.textured) for (const [b, [p, q]] of asset.rootRest) {
    b.position.copy(p);
    b.quaternion.copy(q);
  }
  asset.scene.updateMatrixWorld(true);
  const builder = new ClipBuilder(asset.scene);
  const tHips = findBone(asset.scene, 'Hips');
  const tHipY = tHips ? tHips.getWorldPosition(new THREE.Vector3()).y : 1;

  // each file is downloaded and baked once, however many game animations use it
  const cache = new Map<string, Promise<Baked | null>>();
  const bake = (file: string) => {
    let p = cache.get(file);
    if (!p) {
      p = (async () => {
        const b = (pack && fromPack(pack, file)) ?? (await bakeFBX(await fbxLoader(), file));
        if (b) b.dy = b.dy.map((d) => d * tHipY);
        return b;
      })().catch((e) => {
        console.warn(`Animation ${file} skipped`, e);
        return null;
      });
      cache.set(file, p);
    }
    return p;
  };

  await Promise.all(
    entries.map(async ([name, spec]) => {
      let baked: Baked | null = null;
      let speed = 1;
      if (typeof spec === 'string') baked = await bake(spec);
      else if ('compose' in spec) {
        const [run, dive] = await Promise.all([bake(spec.run), bake(spec.dive)]);
        if (run && dive) baked = shoulderTackle(slice(run, spec.runFrom, spec.runTo), slice(dive, spec.diveFrom, spec.diveTo), spec.blend ?? 0.14);
      } else {
        const b = await bake(spec.file);
        if (b) {
          baked = slice(b, spec.from, spec.to);
          if (spec.mirror) baked = { dy: baked.dy, q: baked.q.map(mirrorFrame) };
          if (spec.release !== undefined) RELEASE_AT[name] = spec.release;
          speed = spec.speed ?? 1;
        }
      }
      if (!baked || baked.q.length < 2) return;
      const frames: KeyPose[] = baked.dy.map((dy, i) => ({ t: i / FPS / speed, p: { bones: {}, hips: { dy } } }));
      asset.clips.set(name as AnimName, builder.build(name, frames, baked.q));
    }),
  );

  // gait speeds again: the Mixamo jog / sprint stride differently from the built-in clips
  asset.gaitSpeed = { ...asset.gaitSpeed, ...measureGaits(asset.scene, asset.clips, asset.height) };

  sk.bones.forEach((b, i) => {
    b.position.copy(saved[i][0]);
    b.quaternion.copy(saved[i][1]);
    b.scale.copy(saved[i][2]);
  });
  // Leave the template in Idle so new players start from it.
  const mixer = new THREE.AnimationMixer(asset.scene);
  const idle = asset.clips.get('idle');
  if (idle) {
    mixer.clipAction(idle).play();
    mixer.update(0);
    mixer.uncacheRoot(asset.scene);
  }
  asset.scene.updateMatrixWorld(true);
}
