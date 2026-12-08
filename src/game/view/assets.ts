import * as THREE from 'three';
import { prepareMuscle } from './muscle';
import { CORE_POSES } from './poses';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Player model: Shannon (Mixamo), converted with scripts/shannon_to_glb.py: textured skin and
 * hair, plain Shirt / Shorts / Socks / Shoes parts the kit recolours, and an Idle action.
 * LEGACY_MODEL_URL (the Quaternius low-poly man) is used if it fails to load. To swap models, point MODEL_URL at
 * another rigged GLB and map its clip names below. Clips are retargeted by bone name;
 * anything missing is generated from the Idle pose, and anything that can't be matched
 * falls back to Idle, so a player never T-poses.
 */
export const MODEL_URL = './models/shannon.glb';
export const LEGACY_MODEL_URL = './models/rugby_player.glb';

export type AnimName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sidestepL'
  | 'sidestepR'
  | 'pass'
  | 'catch'
  | 'kick'
  | 'tackle'
  | 'dive'
  | 'fall'
  | 'getup'
  | 'celebrate'
  | 'handoff'
  | 'bind'
  | 'lying'
  | 'carry'
  | 'base'
  | 'carryR'
  | 'carryL'
  | 'carry2'
  | 'passR'
  | 'passL'
  | 'longR'
  | 'longL'
  | 'popR'
  | 'popL'
  | 'catchChest'
  | 'catchHigh'
  | 'catchLow'
  | 'callBall'
  | 'punt'
  | 'grubber'
  | 'chip'
  | 'placeKick'
  | 'tackleSide'
  | 'tackleFront'
  | 'tackleBehind'
  | 'ankleTap'
  | 'smother'
  | 'hitBack'
  | 'hitFwd'
  | 'hitSideR'
  | 'stumble'
  | 'lieFront'
  | 'lieBack'
  | 'lieFrontPlace'
  | 'lieBackPlace'
  | 'lieWrap'
  | 'getupFront'
  | 'getupBack'
  | 'scrumCrouch'
  | 'scrumBind'
  | 'scrumPush'
  | 'ruckBind'
  | 'jackal'
  | 'clearout'
  | 'maulBind'
  | 'maulCarry'
  | 'basePassR'
  | 'lineoutJump'
  | 'lift'
  | 'liftDip'
  | 'lineoutThrow'
  | 'hitSideL'
  | 'basePassL'
  /** Mixamo: jogging gait between walk and sprint; defensive-line ready stance */
  | 'jog'
  | 'defend';

/** Source clip for each game animation (first match wins). */
export const CLIP_SOURCES: Partial<Record<AnimName, string[]>> = {
  idle: ['Man_Idle', 'idle', 'Idle'],
  walk: ['Man_Walk', 'walk', 'Walk'],
  run: ['Man_Run', 'run', 'Run'],
  fall: ['Man_Death', 'Death'],
  celebrate: ['Man_Jump', 'Jump'],
  handoff: ['Man_Punch', 'Punch'],
};

/** Generic bone keys -> candidate names in the model (Quaternius first, Mixamo as fallback). */
const BONES: Record<string, string[]> = {
  Hips: ['Hips', 'mixamorigHips'],
  Spine: ['Abdomen', 'mixamorigSpine'],
  Chest: ['Torso', 'mixamorigSpine2', 'mixamorigSpine1'],
  Neck: ['Neck', 'mixamorigNeck'],
  Head: ['Head', 'mixamorigHead'],
  LShoulder: ['ShoulderL', 'Shoulder.L', 'mixamorigLeftShoulder'],
  LArm: ['UpperArmL', 'UpperArm.L', 'mixamorigLeftArm'],
  LForeArm: ['LowerArmL', 'LowerArm.L', 'mixamorigLeftForeArm'],
  LHand: ['PalmL', 'Palm.L', 'mixamorigLeftHand'],
  RShoulder: ['ShoulderR', 'Shoulder.R', 'mixamorigRightShoulder'],
  RArm: ['UpperArmR', 'UpperArm.R', 'mixamorigRightArm'],
  RForeArm: ['LowerArmR', 'LowerArm.R', 'mixamorigRightForeArm'],
  RHand: ['PalmR', 'Palm.R', 'mixamorigRightHand'],
  LUpLeg: ['UpperLegL', 'UpperLeg.L', 'mixamorigLeftUpLeg'],
  LLeg: ['LowerLegL', 'LowerLeg.L', 'mixamorigLeftLeg'],
  LFoot: ['FootL', 'Foot.L', 'mixamorigLeftFoot'],
  RUpLeg: ['UpperLegR', 'UpperLeg.R', 'mixamorigRightUpLeg'],
  RLeg: ['LowerLegR', 'LowerLeg.R', 'mixamorigRightLeg'],
  RFoot: ['FootR', 'Foot.R', 'mixamorigRightFoot'],
};

export function findBone(root: THREE.Object3D, key: string): THREE.Object3D | null {
  const names = BONES[key] ?? [key];
  for (const n of names) {
    const o = root.getObjectByName(n);
    if (o) return o;
  }
  // Mixamo rigs number their prefix when several characters were downloaded (mixamorig5Hips, mixamorig:Hips)
  const want = new Set(names.filter((n) => n.startsWith('mixamorig')).map((n) => n.slice(9)));
  if (!want.size) return null;
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (!hit && /^mixamorig\d*:?/.test(o.name) && want.has(o.name.replace(/^mixamorig\d*:?/, ''))) hit = o;
  });
  return hit;
}

export interface PlayerAsset {
  scene: THREE.Object3D;
  clips: Map<AnimName, THREE.AnimationClip>;
  height: number;
  /** model-space anchor points measured in the idle pose (metres, unscaled) */
  backZ: number;
  backY: number;
  /** front of the chest at backY (for the shirt sponsor) */
  frontZ: number;
  /** outside of one sleeve and the front of the same-side thigh (kit logos) */
  sleeve: THREE.Vector3;
  shorts: THREE.Vector3;
  headCenter: THREE.Vector3;
  headRadius: number;
  /** the bare skull (no hair): centre at eye height, half-widths x/z and the height above the eyes */
  skull: { c: THREE.Vector3; rx: number; ry: number; rz: number };
  /** the head bone's world matrix when the anchors were measured (rest pose, not the idle pose) */
  headRest: THREE.Matrix4;
  eyes: THREE.Vector3[];
  /** realistic textured model (face painted in the skin texture): no cartoon proportions or eyebrows */
  textured: boolean;
  /** rest (T-pose) transform of root bones, as stored in the file (skeleton.pose() can't rebuild these
   * when the armature node above them is scaled or rotated, as in Blender exports) */
  rootRest: Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion]>;
  /** ground speed (m/s) of the walk / run clips at normal playback */
  gaitSpeed?: Partial<Record<AnimName, number>>;
}

let pending: Promise<PlayerAsset | null> | null = null;

export function loadPlayerAsset(renderer?: THREE.WebGLRenderer): Promise<PlayerAsset | null> {
  if (pending) return pending;
  pending = new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    if (renderer) loader.setKTX2Loader(new KTX2Loader().setTranscoderPath('./basis/').detectSupport(renderer));
    const tryLoad = (url: string, fallback?: string) =>
      loader.load(
        url,
        (gltf) => {
          try {
            const asset = prepare(gltf.scene, gltf.animations);
            // optional Mixamo clips from public/models/anims (see docs/anims/REPORT.md)
            import('./mixamo')
              .then((m) => m.loadExtraClips(asset))
              .catch((e) => console.warn('Extra animations skipped', e))
              .finally(() => resolve(asset));
          } catch (e) {
            console.warn('Player model could not be prepared', e);
            if (fallback) tryLoad(fallback);
            else resolve(null);
          }
        },
        undefined,
        (err) => {
          console.warn('Player model failed to load', err);
          if (fallback) tryLoad(fallback);
          else resolve(null);
        },
      );
    // dev: ?legacymodel shows the old low-poly player (before / after comparisons)
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('legacymodel')) tryLoad(LEGACY_MODEL_URL);
    else tryLoad(MODEL_URL, LEGACY_MODEL_URL);
  });
  return pending;
}

// ------------------------------------------------------------------ retargeting

const norm = (s: string) => s.toLowerCase().replace(/^mixamorig\d*:?/, '').replace(/[^a-z0-9]/g, '');

/**
 * Keeps only tracks whose bone exists in the model (matched by normalised name) and
 * drops scale tracks so per-player body proportions survive. Returns null if nothing matches.
 */
export function retargetClip(clip: THREE.AnimationClip, root: THREE.Object3D, name: string): THREE.AnimationClip | null {
  const byNorm = new Map<string, string>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) byNorm.set(norm(o.name), o.name);
  });
  const tracks: THREE.KeyframeTrack[] = [];
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.');
    const node = t.name.slice(0, dot);
    const prop = t.name.slice(dot + 1);
    if (prop === 'scale') continue;
    const target = byNorm.get(norm(node));
    if (!target) continue;
    const c = t.clone();
    c.name = `${target}.${prop}`;
    tracks.push(c);
  }
  if (!tracks.length) return null;
  return new THREE.AnimationClip(name, clip.duration, tracks);
}

type TrackCtor = new (name: string, times: Float32Array, values: Float32Array) => THREE.KeyframeTrack;

function reverseClip(clip: THREE.AnimationClip, name: string): THREE.AnimationClip {
  const tracks = clip.tracks.map((t) => {
    const size = t.getValueSize();
    const n = t.times.length;
    const times = new Float32Array(n);
    const values = new Float32Array(t.values.length);
    for (let i = 0; i < n; i++) {
      times[i] = clip.duration - t.times[n - 1 - i];
      values.set(t.values.subarray((n - 1 - i) * size, (n - i) * size), i * size);
    }
    return new (t.constructor as TrackCtor)(t.name, times, values);
  });
  return new THREE.AnimationClip(name, clip.duration, tracks);
}



/** How fast each gait really travels (stride length / cycle time), so playback can be matched to
 * the player's ground speed and the feet stop sliding. Measured from the left foot's swing. */
export function measureGaits(scene: THREE.Object3D, clips: Map<AnimName, THREE.AnimationClip>, height: number) {
  const mixer = new THREE.AnimationMixer(scene);
  const gaitSpeed: Partial<Record<AnimName, number>> = {};
  const unit = 1.83 / (height * 1.02); // model units -> metres for an average player
  const RANGE: Partial<Record<AnimName, [number, number]>> = { walk: [0.8, 3], jog: [1.8, 6], run: [3, 9.5] };
  for (const name of ['walk', 'jog', 'run'] as AnimName[]) {
    const clip = clips.get(name);
    const foot = findBone(scene, 'LFoot');
    if (!clip || !foot || clip.duration <= 0) continue;
    mixer.stopAllAction();
    const act = mixer.clipAction(clip);
    act.reset().play();
    // a clip can hold several strides: measure one cycle's swing and how many cycles there are
    const N = Math.max(24, Math.round(clip.duration * 60));
    const zs: number[] = [];
    const wp = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      mixer.setTime((clip.duration * i) / N);
      scene.updateMatrixWorld(true);
      foot.getWorldPosition(wp);
      zs.push(wp.z);
    }
    act.stop();
    const lo = Math.min(...zs);
    const hi = Math.max(...zs);
    const mid = (lo + hi) / 2;
    let cycles = 0;
    for (let i = 1; i < zs.length; i++) if (zs[i - 1] < mid && zs[i] >= mid) cycles++;
    const speed = (2 * (hi - lo) * unit * Math.max(1, cycles)) / clip.duration;
    const [min, max] = RANGE[name]!;
    if (Number.isFinite(speed) && speed >= min && speed <= max) gaitSpeed[name] = speed;
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  return gaitSpeed;
}

// ------------------------------------------------------------------ preparation

/** far-away copy of a part (shown instead of the full-detail one when the player is small on screen) */
export const isLite = (m: THREE.Object3D) => /^lite/i.test(m.name);

function measure(meshes: THREE.SkinnedMesh[]) {
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  const byMat = new Map<string, THREE.Vector3[]>();
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    const name = (m.material as THREE.Material).name;
    const list: THREE.Vector3[] = [];
    // the far-away (Lite_*) copies get their points too, but anchors come from the full-detail parts
    const lite = isLite(m);
    for (let i = 0; i < pos.count; i++) {
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld);
      if (!lite) box.expandByPoint(v);
      list.push(v.clone());
    }
    if (!lite) byMat.set(name, (byMat.get(name) ?? []).concat(list));
    (m.userData as { pts?: THREE.Vector3[] }).pts = list;
  }
  return { box, byMat };
}

/**
 * Per-vertex look masks (vec4 aLook), so one skin material can paint variety without new textures:
 * x = beard/stubble area, y = scalp (buzz cut), z = tape (1 thigh, 0.6 wrist), w = sock depth from its top
 * (0..1 down the sock, -1 elsewhere: rolled-down socks).
 */
function lookMasks(meshes: THREE.SkinnedMesh[], scene: THREE.Object3D, height: number, hc: THREE.Vector3, r0: number, eyes: THREE.Vector3[]) {
  const sm = (a: number, b: number, x: number) => {
    const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const r = r0 * 0.85; // skull, without the hair
  const ey = eyes.length ? eyes.reduce((a, e) => a + e.y, 0) / eyes.length : hc.y - r * 0.1;
  const ez = eyes.length ? eyes.reduce((a, e) => a + e.z, 0) / eyes.length : hc.z + r;
  const neckY = findBone(scene, 'Neck')?.getWorldPosition(new THREE.Vector3()).y ?? hc.y - r * 1.4;
  const knee = findBone(scene, 'LLeg')?.getWorldPosition(new THREE.Vector3()).y ?? height * 0.28;
  const hip = findBone(scene, 'LUpLeg')?.getWorldPosition(new THREE.Vector3()).y ?? height * 0.5;
  const shortsBottom = knee + (hip - knee) * 0.42;
  const sockTop = knee - height * 0.035;
  const wrists = (['L', 'R'] as const).map((k) => {
    const h = findBone(scene, `${k}Hand`)?.getWorldPosition(new THREE.Vector3());
    const e = findBone(scene, `${k}ForeArm`)?.getWorldPosition(new THREE.Vector3());
    return h && e ? { h, d: h.clone().sub(e).normalize() } : null;
  });
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const name = (m.material as THREE.Material).name.toLowerCase();
    const pos = m.geometry.attributes.position;
    const look = new Float32Array(pos.count * 4);
    const skinPart = name === 'skin' || name === 'pants';
    const sockPart = name.startsWith('sock') || name === 'pants';
    let sockMaxY = -Infinity;
    if (name.startsWith('sock')) for (let i = 0; i < pos.count; i++) sockMaxY = Math.max(sockMaxY, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y);
    for (let i = 0; i < pos.count; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      let beard = 0;
      let scalp = 0;
      let tape = 0;
      let sock = -1;
      if (name === 'skin' && v.y > neckY - r * 0.2) {
        const fz = (v.z - hc.z) / r; // +1 front of the face, -1 back of the head
        // beard: jaw, chin, cheeks below the cheekbones and the upper lip, front half of the head
        const below = sm(ey - r * 0.4, ey - r * 0.62, v.y);
        const front = sm(-0.35, 0.1, fz);
        const neckFade = sm(neckY - r * 0.15, neckY + r * 0.25, v.y);
        const lips = Math.abs(v.x - hc.x) < r * 0.2 && v.y < ey - r * 0.62 && v.y > ey - r * 0.82 && v.z > ez - r * 0.1 ? 0.25 : 1;
        beard = below * front * neckFade * lips;
        // scalp: above a hairline that is high at the front and low at the back
        const line = ey + r * (0.42 - 0.75 * sm(0.3, -0.6, fz));
        scalp = sm(line - r * 0.05, line + r * 0.12, v.y) * (1 - beard);
      }
      if (skinPart && v.y > sockTop && v.y < shortsBottom) {
        // thigh tape just above the knee (lifting tape on lineout forwards)
        if (v.y > knee + height * 0.03 && v.y < knee + height * 0.062) tape = 1;
      }
      if (name === 'skin') {
        for (const w of wrists) {
          if (!w) continue;
          const t = v.clone().sub(w.h).dot(w.d);
          const rad = v.clone().sub(w.h).addScaledVector(w.d, -t).length();
          if (t > -height * 0.04 && t < -height * 0.012 && rad < height * 0.04) tape = 0.6;
        }
      }
      if (sockPart) {
        if (name === 'pants' && v.y <= sockTop) sock = (sockTop - v.y) / (height * 0.2);
        else if (name.startsWith('sock')) sock = (sockMaxY - v.y) / (height * 0.2);
      }
      look.set([beard, scalp, tape, sock], i * 4);
    }
    m.geometry.setAttribute('aLook', new THREE.BufferAttribute(look, 4));
  }
}

function prepare(gltfScene: THREE.Object3D, animations: THREE.AnimationClip[]): PlayerAsset {
  // Wrap so we can turn the model to face +Z and stand it on y = 0.
  const scene = new THREE.Group();
  scene.add(gltfScene);
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  if (!meshes.length) throw new Error('No skinned meshes in player model');
  const rootRest = new Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion]>();
  scene.traverse((o) => {
    if ((o as THREE.Bone).isBone && !(o.parent as THREE.Bone | null)?.isBone) rootRest.set(o, [o.position.clone(), o.quaternion.clone()]);
  });

  // Retarget the source clips by bone name.
  const clips = new Map<AnimName, THREE.AnimationClip>();
  for (const [name, sources] of Object.entries(CLIP_SOURCES) as [AnimName, string[]][]) {
    const src = animations.find((a) => sources.includes(a.name));
    const c = src && retargetClip(src, scene, name);
    if (c) clips.set(name, c);
  }
  const idle = clips.get('idle');
  if (!idle) throw new Error('Model has no usable idle clip');

  // Pose the model in frame 0 of Idle: every measurement and every generated clip starts from here.
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(idle).play();
  mixer.update(0);
  scene.updateMatrixWorld(true);

  // Which way does the face point? The eyes sit in front of the head bone.
  let m0 = measure(meshes);
  const eyePts = m0.byMat.get('Eyes') ?? [];
  const headBone = findBone(scene, 'Head');
  const headPos = headBone ? headBone.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  const eyeC = eyePts.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, eyePts.length));
  const yaw = eyePts.length ? Math.atan2(eyeC.x - headPos.x, eyeC.z - headPos.z) : 0;
  gltfScene.rotation.y = -yaw;
  scene.updateMatrixWorld(true);
  m0 = measure(meshes);
  gltfScene.position.y = -m0.box.min.y;
  scene.updateMatrixWorld(true);
  const { box, byMat } = measure(meshes);
  const height = box.max.y - box.min.y;

  // Trim masks: collar + cuffs on the shirt, hoops on the socks (a vertex attribute, no textures).
  for (const m of meshes) {
    const name = (m.material as THREE.Material).name;
    const pts = (m.userData as { pts: THREE.Vector3[] }).pts;
    const trim = new Float32Array(pts.length);
    if (/^shirt$/i.test(name)) {
      const top = Math.max(...pts.map((p) => p.y));
      const skin = m.geometry.attributes.skinIndex;
      const wts = m.geometry.attributes.skinWeight;
      const bones = m.skeleton.bones;
      const armBones = new Set([findBone(scene, 'LArm'), findBone(scene, 'RArm'), findBone(scene, 'LForeArm'), findBone(scene, 'RForeArm')].filter(Boolean));
      const shL = findBone(scene, 'LArm')?.getWorldPosition(new THREE.Vector3());
      const shR = findBone(scene, 'RArm')?.getWorldPosition(new THREE.Vector3());
      const armDist = pts.map((p, i) => {
        let best = 0;
        let bi = -1;
        for (let k = 0; k < 4; k++) {
          const w = wts.getComponent(i, k);
          if (w > best) {
            best = w;
            bi = skin.getComponent(i, k);
          }
        }
        if (bi < 0 || !armBones.has(bones[bi])) return -1;
        const sh = p.x > 0 ? shL : shR;
        return sh ? p.distanceTo(sh) : -1;
      });
      const maxArm = Math.max(...armDist);
      const neck = findBone(scene, 'Neck')?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, top, 0);
      pts.forEach((p, i) => {
        const collar = p.y > top - height * 0.035 && Math.hypot(p.x - neck.x, p.z - neck.z) < height * 0.06;
        const cuff = armDist[i] > 0 && armDist[i] > maxArm - height * 0.022;
        trim[i] = collar || cuff ? 1 : 0;
      });
    } else if (/^socks?$/i.test(name)) {
      // separate sock mesh: two hoops near the top
      const top = Math.max(...pts.map((p) => p.y));
      pts.forEach((p, i) => {
        const u = (top - p.y) / (height * 0.2);
        trim[i] = u < 0.08 || (u > 0.16 && u < 0.26) ? 1 : 0;
      });
    } else if (/^pants$/i.test(name)) {
      // The model wears long trousers: cut them into rugby shorts, bare knees and long socks.
      const knee = findBone(scene, 'LLeg')?.getWorldPosition(new THREE.Vector3()).y ?? height * 0.28;
      const hip = findBone(scene, 'LUpLeg')?.getWorldPosition(new THREE.Vector3()).y ?? height * 0.5;
      const shortsBottom = knee + (hip - knee) * 0.42;
      const sockTop = knee - height * 0.035;
      const region = pts.map((p) => (p.y > shortsBottom ? 0 : p.y > sockTop ? 1 : 2));
      pts.forEach((p, i) => {
        if (region[i] !== 2) return;
        const u = (sockTop - p.y) / (height * 0.2); // 0 at the top of the sock
        trim[i] = u < 0.08 || (u > 0.16 && u < 0.26) ? 1 : 0;
      });
      const g = m.geometry;
      const index = g.index ? Array.from(g.index.array as ArrayLike<number>) : pts.map((_, i) => i);
      const buckets: number[][] = [[], [], []];
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
        const r = Math.round((region[a] + region[b] + region[c]) / 3);
        buckets[r].push(a, b, c);
      }
      g.clearGroups();
      const sorted: number[] = [];
      buckets.forEach((bk, r) => {
        if (!bk.length) return;
        g.addGroup(sorted.length, bk.length, r);
        sorted.push(...bk);
      });
      g.setIndex(sorted);
      m.userData.legSplit = true;
    }
    m.geometry.setAttribute('aTrim', new THREE.BufferAttribute(trim, 1));
    m.frustumCulled = false;
    delete (m.userData as { pts?: unknown }).pts;
  }

  // Anchors for the shirt number, scrum cap and eyebrows.
  const shirt = byMat.get('Shirt') ?? [];
  let backZ = -height * 0.07;
  let backY = height * 0.7;
  const spine = shirt.filter((p) => Math.abs(p.x) < height * 0.05);
  if (spine.length) {
    const ys = spine.map((p) => p.y);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    backY = lo + (hi - lo) * 0.6;
    // look a little wider than the centre line (the low-poly shirt has few vertices on it)
    const band = shirt.filter((p) => Math.abs(p.x) < height * 0.1 && Math.abs(p.y - backY) < height * 0.06);
    if (band.length) backZ = Math.min(...band.map((p) => p.z));
  }
  let frontZ = height * 0.07;
  {
    // the low-poly shirt has few vertices on the centre line: look a little wider for the chest
    const band = shirt.filter((p) => Math.abs(p.x) < height * 0.1 && Math.abs(p.y - backY) < height * 0.06);
    if (band.length) frontZ = Math.max(...band.map((p) => p.z));
  }
  // sleeve: the outermost shirt points on the +x side
  let sleeve = new THREE.Vector3(height * 0.15, backY + height * 0.08, 0);
  {
    const side = shirt.filter((p) => p.x > 0);
    if (side.length) {
      const maxX = Math.max(...side.map((p) => p.x));
      const outer = side.filter((p) => p.x > maxX * 0.86);
      const y = outer.reduce((a, p) => a + p.y, 0) / outer.length;
      const z = outer.reduce((a, p) => a + p.z, 0) / outer.length;
      sleeve = new THREE.Vector3(maxX, y, z);
    }
  }
  // shorts: front of the +x thigh, a little below the waistband
  let shorts = new THREE.Vector3(height * 0.08, height * 0.45, height * 0.06);
  {
    const pants = byMat.get('Pants') ?? byMat.get('Shorts') ?? [];
    if (pants.length) {
      const top = Math.max(...pants.map((p) => p.y));
      const y = top - height * 0.09;
      const leg = pants.filter((p) => p.x > height * 0.03 && p.x < height * 0.13 && Math.abs(p.y - y) < height * 0.03);
      if (leg.length) shorts = new THREE.Vector3(leg.reduce((a, p) => a + p.x, 0) / leg.length, y, Math.max(...leg.map((p) => p.z)));
    }
  }
  const hair = [...(byMat.get('Hair') ?? []), ...(byMat.get('Hair2') ?? [])];
  const neckY = findBone(scene, 'Head')?.getWorldPosition(new THREE.Vector3()).y ?? height * 0.85;
  const headPts = [...hair, ...(byMat.get('Skin') ?? []).filter((p) => p.y > neckY)];
  const hb = new THREE.Box3().setFromPoints(headPts.length ? headPts : [new THREE.Vector3(0, height * 0.92, 0)]);
  const headCenter = hb.getCenter(new THREE.Vector3());
  const headRadius = Math.max(hb.max.x - hb.min.x, hb.max.z - hb.min.z) / 2;
  const eyesNow = byMat.get('Eyes') ?? [];
  const eyes = [eyesNow.filter((p) => p.x > 0), eyesNow.filter((p) => p.x <= 0)]
    .filter((l) => l.length)
    .map((l) => l.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / l.length));

  // the head bone's world matrix in the pose the anchors were measured in (attach head gear in its frame)
  const headRest = (findBone(scene, 'Head')?.matrixWorld ?? new THREE.Matrix4()).clone();
  // the skull without the hair (scrum caps): an ellipsoid round the top of the head, centred at eye height
  let skull = { c: headCenter.clone(), rx: headRadius * 0.85, ry: headRadius * 0.85, rz: headRadius * 0.9 };
  {
    const ey = eyes.length ? eyes.reduce((a, e) => a + e.y, 0) / eyes.length : headCenter.y;
    const top = (byMat.get('Skin') ?? []).filter((p) => p.y > ey - headRadius * 0.05);
    if (top.length > 20) {
      const b = new THREE.Box3().setFromPoints(top);
      skull = { c: new THREE.Vector3((b.min.x + b.max.x) / 2, ey, (b.min.z + b.max.z) / 2), rx: (b.max.x - b.min.x) / 2, ry: b.max.y - ey, rz: (b.max.z - b.min.z) / 2 };
    }
  }
  // per-body-part muscle (realistic model) and the look masks: beard, scalp, tape, sock roll
  const tm0 = performance.now();
  prepareMuscle(meshes, height, isLite, findBone(scene, 'Head')?.getWorldPosition(new THREE.Vector3()).y ?? height * 0.88);
  lookMasks(meshes, scene, height, headCenter, headRadius, eyes);
  if (import.meta.env.DEV) console.info(`[player] muscle + look masks ${(performance.now() - tm0).toFixed(0)} ms`);

  // Generated / derived clips, then fill any gaps with Idle so nothing can T-pose.
  const fall = clips.get('fall');
  if (fall) clips.set('getup', reverseClip(fall, 'getup'));
  const synth = new ClipBuilder(scene);
  for (const [name, frames] of Object.entries(POSES) as [AnimName, KeyPose[]][]) {
    if (!clips.has(name)) {
      try {
        clips.set(name, synth.build(name, frames));
      } catch (e) {
        console.warn(`Could not build ${name}, using idle`, e);
      }
    }
  }
  if (!clips.has('walk')) clips.set('walk', clips.get('run') ?? idle);
  if (!clips.has('run')) clips.set('run', clips.get('walk') ?? idle);
  if (!clips.has('jog')) clips.set('jog', clips.get('run') ?? idle);
  if (!clips.has('defend')) clips.set('defend', idle);
  const all = ['idle', 'walk', 'run', 'sidestepL', 'sidestepR', 'pass', 'catch', 'kick', 'tackle', 'dive', 'fall', 'getup', 'celebrate', 'handoff', 'bind', 'lying', 'carry', 'base', ...Object.keys(CORE_POSES)] as AnimName[];
  for (const n of all) if (!clips.has(n)) clips.set(n, idle);

  const gaitSpeed = measureGaits(scene, clips, height);

  // Leave the template in the Idle pose so every clone starts from it.
  mixer.stopAllAction();
  mixer.clipAction(idle).play();
  mixer.update(0);
  mixer.uncacheRoot(scene);
  scene.updateMatrixWorld(true);
    const textured = meshes.some((m) => /^skin$/i.test((m.material as THREE.Material).name) && !!(m.material as THREE.MeshStandardMaterial).map);
  return { scene, clips, height, backZ, backY, frontZ, sleeve, shorts, headCenter, headRadius, skull, headRest, eyes, textured, rootRest, gaitSpeed };
}

// ------------------------------------------------------------------ procedural clips
// Poses are offsets from the Idle pose (arms hanging). Model space: facing +Z, left = +X, up = +Y.
// Arm forward = x -90, arm out sideways = z +90 (left) / -90 (right); elbow bend = x -;
// thigh forward = x -, knee bend = x +; bend at the waist = x +; twist = y.

type Rot = [axis: 'x' | 'y' | 'z', deg: number][];
export interface PoseDef {
  bones: Partial<Record<string, Rot>>;
  hips?: { dy?: number; dz?: number; rot?: Rot };
}
export interface KeyPose {
  t: number;
  p: PoseDef;
}
const IDLE: PoseDef = { bones: {} };

const CROUCH: PoseDef = {
  bones: { LUpLeg: [['x', -65]], RUpLeg: [['x', -65]], LLeg: [['x', 85]], RLeg: [['x', 85]], Spine: [['x', 25]] },
  hips: { dy: -0.3, rot: [['x', 15]] },
};
const merge = (...ps: Partial<PoseDef>[]): PoseDef => ({
  bones: Object.assign({}, ...ps.map((p) => p.bones ?? {})),
  hips: ps.reduce<PoseDef['hips']>((h, p) => (p.hips ? { ...h, ...p.hips } : h), undefined),
});
const BIND_POSE = (lean: number, legL: number, legR: number) =>
  merge(CROUCH, {
    bones: {
      Spine: [['x', lean]],
      Chest: [['x', 15]],
      LArm: [['x', -70], ['z', -25]],
      RArm: [['x', -70], ['z', 25]],
      LForeArm: [['x', -50]],
      RForeArm: [['x', -50]],
      Head: [['x', -35]],
      LUpLeg: [['x', legL]],
      RUpLeg: [['x', legR]],
      LLeg: [['x', 85]],
      RLeg: [['x', 85]],
    },
    hips: { dy: -0.36, rot: [['x', 28]] },
  });

const POSES: Partial<Record<AnimName, KeyPose[]>> = {
  carry: [{ t: 0, p: { bones: { RArm: [['x', -30]], RForeArm: [['x', -70]] } } }],
  sidestepL: [
    { t: 0, p: IDLE },
    { t: 0.12, p: { bones: { LUpLeg: [['z', 25]], RUpLeg: [['z', 6], ['x', -20]], RLeg: [['x', 40]], Spine: [['z', -12]], LArm: [['z', 30]] }, hips: { dy: -0.1, rot: [['z', 14]] } } },
    { t: 0.32, p: { bones: { RUpLeg: [['z', -18]], LLeg: [['x', 30]], Spine: [['z', 8]] }, hips: { dy: -0.05, rot: [['z', -8]] } } },
    { t: 0.45, p: IDLE },
  ],
  sidestepR: [
    { t: 0, p: IDLE },
    { t: 0.12, p: { bones: { RUpLeg: [['z', -25]], LUpLeg: [['z', -6], ['x', -20]], LLeg: [['x', 40]], Spine: [['z', 12]], RArm: [['z', -30]] }, hips: { dy: -0.1, rot: [['z', -14]] } } },
    { t: 0.32, p: { bones: { LUpLeg: [['z', 18]], RLeg: [['x', 30]], Spine: [['z', -8]] }, hips: { dy: -0.05, rot: [['z', 8]] } } },
    { t: 0.45, p: IDLE },
  ],
  pass: [
    { t: 0, p: IDLE },
    { t: 0.14, p: { bones: { Spine: [['y', -30]], Chest: [['y', -15]], LArm: [['x', -60], ['y', -40]], RArm: [['x', -45], ['y', -50]], LForeArm: [['x', -50]], RForeArm: [['x', -40]] } } },
    { t: 0.3, p: { bones: { Spine: [['y', 30]], Chest: [['y', 15]], LArm: [['x', -85], ['y', 40]], RArm: [['x', -80], ['y', 30]], LForeArm: [['x', -10]], RForeArm: [['x', -10]] } } },
    { t: 0.55, p: IDLE },
  ],
  catch: [
    { t: 0, p: IDLE },
    { t: 0.15, p: { bones: { LArm: [['x', -100]], RArm: [['x', -100]], LForeArm: [['x', -20]], RForeArm: [['x', -20]], Spine: [['x', 8]] } } },
    { t: 0.35, p: { bones: { LArm: [['x', -50], ['z', -15]], RArm: [['x', -50], ['z', 15]], LForeArm: [['x', -90]], RForeArm: [['x', -90]], Spine: [['x', 10]] } } },
    { t: 0.5, p: IDLE },
  ],
  kick: [
    { t: 0, p: IDLE },
    { t: 0.18, p: { bones: { LArm: [['z', 45]], RArm: [['x', -40]], RUpLeg: [['x', 35]], RLeg: [['x', 80]], Spine: [['x', -5]] }, hips: { dy: -0.04 } } },
    { t: 0.36, p: { bones: { LArm: [['z', 55]], RArm: [['x', 30]], RUpLeg: [['x', -100]], RLeg: [['x', 5]], Spine: [['x', -14]] }, hips: { dy: 0.02, rot: [['x', -8]] } } },
    { t: 0.7, p: IDLE },
  ],
  tackle: [
    { t: 0, p: IDLE },
    { t: 0.18, p: merge(CROUCH, { bones: { Spine: [['x', 40]], Chest: [['x', 15]], LArm: [['x', -90]], RArm: [['x', -90]], LForeArm: [['x', -45]], RForeArm: [['x', -45]], Head: [['x', -30]] } }) },
    { t: 0.42, p: { bones: { Spine: [['x', 20]], LArm: [['x', -150]], RArm: [['x', -150]], LForeArm: [['x', -40]], RForeArm: [['x', -40]], LUpLeg: [['x', 25]], RUpLeg: [['x', 40]], LLeg: [['x', 30]], Head: [['x', -40]] }, hips: { dy: -0.6, dz: 0.3, rot: [['x', 65]] } } },
  ],
  dive: [
    { t: 0, p: merge(CROUCH, { bones: { LArm: [['x', -120]], RArm: [['x', -120]] } }) },
    { t: 0.25, p: { bones: { LArm: [['x', -165]], RArm: [['x', -165]], LUpLeg: [['x', 25]], RUpLeg: [['x', 15]], Head: [['x', -45]] }, hips: { dy: -0.4, dz: 0.4, rot: [['x', 80]] } } },
    { t: 0.5, p: { bones: { LArm: [['x', -170]], RArm: [['x', -170]], LUpLeg: [['x', 10]], RUpLeg: [['x', 8]], LLeg: [['x', 20]], RLeg: [['x', 30]], Head: [['x', -40]] }, hips: { dy: -0.82, dz: 0.3, rot: [['x', 88]] } } },
  ],
  // scrum-half crouched at the back of the ruck, hands on the ball, looking up at the line
  base: (() => {
    // Deep, wide squat behind the ruck: knees bent hard, back almost flat, both hands down on
    // the ball between his feet, head up scanning the line. A slight rock sells "ready to pass".
    const pose = (lean: number, headY: number, dy: number): PoseDef =>
      merge(CROUCH, {
        bones: {
          LUpLeg: [['x', -95], ['z', 22]], RUpLeg: [['x', -95], ['z', -22]],
          LLeg: [['x', 120]], RLeg: [['x', 120]],
          Spine: [['x', lean]], Chest: [['x', 18]], Neck: [['x', -20]], Head: [['x', -50], ['y', headY]],
          LArm: [['x', -38], ['z', -14]], RArm: [['x', -38], ['z', 14]],
          LForeArm: [['x', -8]], RForeArm: [['x', -8]],
        },
        hips: { dy, rot: [['x', 25]] },
      });
    return [
      { t: 0, p: pose(62, -12, -0.58) },
      { t: 0.7, p: pose(66, 14, -0.6) },
      { t: 1.4, p: pose(62, -12, -0.58) },
    ];
  })(),
  bind: [
    { t: 0, p: BIND_POSE(45, -65, -65) },
    { t: 0.6, p: BIND_POSE(48, -55, -75) },
    { t: 1.2, p: BIND_POSE(45, -65, -65) },
  ],
};

// the core-actions library replaces the older poses with the same names (base, lying, dive)
Object.assign(POSES, CORE_POSES);

const POSED = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LArm', 'LForeArm', 'LHand', 'RArm', 'RForeArm', 'RHand', 'LUpLeg', 'LLeg', 'RUpLeg', 'RLeg'];
/** In this rig the feet are IK targets parented at the root; they must follow the shins. */
const FOLLOWERS: [string, string][] = [
  ['LFoot', 'LLeg'],
  ['RFoot', 'RLeg'],
];

export class ClipBuilder {
  private bones = new Map<string, { bone: THREE.Object3D; local: THREE.Quaternion; world: THREE.Quaternion; pos: THREE.Vector3; parentInv: THREE.Matrix3 }>();
  private followers: { bone: THREE.Object3D; parent: THREE.Object3D; offset: THREE.Matrix4; pos: THREE.Vector3; quat: THREE.Quaternion }[] = [];

  constructor(private root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const rootInv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (const key of POSED) {
      const bone = findBone(root, key);
      if (!bone) continue;
      const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootInv);
      const parentInv = new THREE.Matrix3();
      if (bone.parent) parentInv.setFromMatrix4(bone.parent.matrixWorld).invert();
      this.bones.set(key, { bone, local: bone.quaternion.clone(), world, pos: bone.position.clone(), parentInv });
    }
    for (const [f, p] of FOLLOWERS) {
      const fb = findBone(root, f);
      const pb = findBone(root, p);
      if (!fb || !pb) continue;
      let isChild = false;
      fb.traverseAncestors((a) => {
        if (a === pb) isChild = true;
      });
      if (isChild) continue;
      const offset = new THREE.Matrix4().copy(pb.matrixWorld).invert().multiply(fb.matrixWorld);
      this.followers.push({ bone: fb, parent: pb, offset, pos: fb.position.clone(), quat: fb.quaternion.clone() });
    }
  }

  private apply(pose: PoseDef, quats?: Map<string, THREE.Quaternion>) {
    const axes = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
    const tmp = new THREE.Quaternion();
    for (const [key, b] of this.bones) {
      const rot = key === 'Hips' ? pose.hips?.rot : pose.bones[key];
      const R = quats?.get(key)?.clone() ?? new THREE.Quaternion();
      for (const [a, deg] of rot ?? []) R.premultiply(tmp.setFromAxisAngle(axes[a], THREE.MathUtils.degToRad(deg)));
      // local' = local * (W^-1 R W): rotate in model-space axes on top of the parent's motion
      b.bone.quaternion.copy(b.local).multiply(b.world.clone().invert().multiply(R).multiply(b.world));
      b.bone.position.copy(b.pos);
      if (key === 'Hips' && pose.hips) b.bone.position.add(new THREE.Vector3(0, pose.hips.dy ?? 0, pose.hips.dz ?? 0).applyMatrix3(b.parentInv));
    }
    for (const f of this.followers) {
      f.bone.position.copy(f.pos);
      f.bone.quaternion.copy(f.quat);
    }
    this.root.updateMatrixWorld(true);
    for (const f of this.followers) {
      const world = new THREE.Matrix4().copy(f.parent.matrixWorld).multiply(f.offset);
      const local = new THREE.Matrix4().copy(f.bone.parent!.matrixWorld).invert().multiply(world);
      local.decompose(f.bone.position, f.bone.quaternion, new THREE.Vector3());
    }
  }

  /** World (model-space) rest rotation of each posable bone, by generic key. */
  restWorld(key: string) {
    return this.bones.get(key)?.world;
  }

  build(name: string, frames: KeyPose[], quats?: Map<string, THREE.Quaternion>[]): THREE.AnimationClip {
    if (frames.length === 1) frames = [frames[0], { ...frames[0], t: 1 }];
    const times = frames.map((f) => f.t);
    const q: Record<string, number[]> = {};
    const p: Record<string, number[]> = {};
    for (const [i, f] of frames.entries()) {
      this.apply(f.p, quats?.[i]);
      for (const { bone } of this.bones.values()) (q[bone.name] ??= []).push(...bone.quaternion.toArray());
      const hips = this.bones.get('Hips');
      if (hips) (p[hips.bone.name] ??= []).push(...hips.bone.position.toArray());
      for (const fl of this.followers) {
        (q[fl.bone.name] ??= []).push(...fl.bone.quaternion.toArray());
        (p[fl.bone.name] ??= []).push(...fl.bone.position.toArray());
      }
    }
    this.apply(IDLE);
    const tracks: THREE.KeyframeTrack[] = [];
    for (const [n, vals] of Object.entries(q)) tracks.push(new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, vals));
    for (const [n, vals] of Object.entries(p)) tracks.push(new THREE.VectorKeyframeTrack(`${n}.position`, times, vals));
    return new THREE.AnimationClip(name, -1, tracks);
  }
}

/** Dev builds: build pose clips live from the page (pose tuning tool). */
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __poseKit: unknown }).__poseKit = {
    build: (asset: PlayerAsset, name: string, frames: KeyPose[]) => {
      // pose the template in Idle frame 0 first: every pose is an offset from it
      const mixer = new THREE.AnimationMixer(asset.scene);
      mixer.clipAction(asset.clips.get('idle')!).play();
      mixer.update(0);
      asset.scene.updateMatrixWorld(true);
      const clip = new ClipBuilder(asset.scene).build(name, frames);
      mixer.stopAllAction();
      mixer.uncacheRoot(asset.scene);
      return clip;
    },
  };
}
