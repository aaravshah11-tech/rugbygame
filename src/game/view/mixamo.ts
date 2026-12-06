/**
 * Optional Mixamo animations. Drop FBX files ("Without Skin", 30 fps) into public/models/anims/
 * and list them in public/models/anims/manifest.json as { "<game anim name>": "<file>.fbx" }.
 * Each clip is retargeted by bone name onto the player model (rotations are taken relative to
 * each rig's T-pose, so the different bone axes don't matter) and baked with the feet following
 * the shins, exactly like the built-in procedural clips. Anything not listed keeps its procedural
 * version. No manifest = nothing is loaded.
 */
import * as THREE from 'three';
import { ClipBuilder, findBone, type AnimName, type KeyPose, type PlayerAsset } from './assets';

const KEYS = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LArm', 'LForeArm', 'LHand', 'RArm', 'RForeArm', 'RHand', 'LUpLeg', 'LLeg', 'RUpLeg', 'RLeg'];
const DIR = './models/anims/';

export async function loadExtraClips(asset: PlayerAsset): Promise<void> {
  let manifest: Record<string, string>;
  try {
    const res = await fetch(`${DIR}manifest.json`, { cache: 'no-cache' });
    // a single-page host answers missing files with index.html: only accept real JSON
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return;
    manifest = (await res.json()) as Record<string, string>;
  } catch {
    return;
  }
  const entries = Object.entries(manifest).filter(([, f]) => typeof f === 'string' && f.toLowerCase().endsWith('.fbx'));
  if (!entries.length) return;
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  const loader = new FBXLoader();

  // Template in its bind (T) pose: Mixamo deltas are measured from T-pose too.
  let skinned: THREE.SkinnedMesh | null = null;
  asset.scene.traverse((o) => {
    if (!skinned && (o as THREE.SkinnedMesh).isSkinnedMesh) skinned = o as THREE.SkinnedMesh;
  });
  if (!skinned) return;
  (skinned as THREE.SkinnedMesh).skeleton.pose();
  asset.scene.updateMatrixWorld(true);
  const builder = new ClipBuilder(asset.scene);
  const tHips = findBone(asset.scene, 'Hips');
  const tHipY = tHips ? tHips.getWorldPosition(new THREE.Vector3()).y : 1;

  for (const [name, file] of entries) {
    try {
      const src = await loader.loadAsync(DIR + file);
      const clip = src.animations[0];
      if (!clip) continue;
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
        continue;
      }
      const sHipY = sHips.getWorldPosition(new THREE.Vector3()).y || 1;
      const mixer = new THREE.AnimationMixer(src);
      mixer.clipAction(clip).play();
      const frames: KeyPose[] = [];
      const quats: Map<string, THREE.Quaternion>[] = [];
      const n = Math.max(2, Math.ceil(clip.duration * 30) + 1);
      const wp = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const t = Math.min(clip.duration, i / 30);
        mixer.setTime(t);
        src.updateMatrixWorld(true);
        const m = new Map<string, THREE.Quaternion>();
        for (const [k, b] of bones) {
          // delta from the source T-pose, expressed in model space: R = Ws (Ls^-1 q) Ws^-1
          const d = b.local.clone().invert().multiply(b.bone.quaternion);
          m.set(k, b.world.clone().multiply(d).multiply(b.world.clone().invert()));
        }
        // hips height change scaled to our rig; travel across the ground is the engine's job
        const dy = (sHips.getWorldPosition(wp).y - sHipY) * (tHipY / sHipY);
        frames.push({ t, p: { bones: {}, hips: { dy } } });
        quats.push(m);
      }
      mixer.stopAllAction();
      asset.clips.set(name as AnimName, builder.build(name, frames, quats));
    } catch (e) {
      console.warn(`Animation ${file} skipped`, e);
    }
  }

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
