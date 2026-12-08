/**
 * Per-body-part muscle for the realistic player model.
 *
 * Instead of stretching the whole model sideways (which also widened heads, hands and feet), each
 * vertex is pushed out along its (seam-smoothed) normal by an amount blended from its bone weights:
 * chest, shoulders/traps, neck, upper arms and thighs. Heads, hands and feet don't move.
 *
 * Done once per build and cached. The offsets are worked out in rest-pose world space (where a
 * centimetre is a centimetre) and mapped back into each mesh's own position space, so meshopt-quantised
 * positions (integers with the scale in the bind matrices) work the same as plain floats.
 */
import * as THREE from 'three';

/** muscle channels: amounts are in metres for a 1.83 m player */
export const CH = ['chest', 'shoulders', 'neck', 'arms', 'thighs'] as const;
const NC = CH.length;
export type Build = Record<(typeof CH)[number], number>;

/** bone (name without the mixamo prefix) -> weight per channel */
const BONE_CH: Record<string, Partial<Record<(typeof CH)[number], number>>> = {
  Hips: { thighs: 0.55, chest: 0.15 },
  Spine: { chest: 0.55 },
  Spine1: { chest: 0.85, shoulders: 0.1 },
  Spine2: { chest: 1, shoulders: 0.35 },
  Neck: { neck: 1, shoulders: 0.3 },
  LeftShoulder: { shoulders: 1, chest: 0.3 },
  RightShoulder: { shoulders: 1, chest: 0.3 },
  LeftArm: { arms: 1, shoulders: 0.25 },
  RightArm: { arms: 1, shoulders: 0.25 },
  LeftForeArm: { arms: 0.45 },
  RightForeArm: { arms: 0.45 },
  LeftUpLeg: { thighs: 1 },
  RightUpLeg: { thighs: 1 },
  LeftLeg: { thighs: 0.4 },
  RightLeg: { thighs: 0.4 },
};
const boneKey = (name: string) => name.replace(/^mixamorig\d*:?/, '');

interface Fields {
  /** count * 3 * NC: the local-space offset of each vertex for 1 m of each channel */
  f: Float32Array;
}

/**
 * Work out the offset fields for every skinned mesh of the template (call once, in the pose the
 * anchors are measured in). Meshes of the same detail level are smoothed together so seams between
 * parts (neck/collar, shirt/arms) move as one.
 */
export function prepareMuscle(meshes: THREE.SkinnedMesh[], height: number, isLite: (m: THREE.Object3D) => boolean, headY: number) {
  const unit = height / 1.83;
  // nothing above the jaw moves: the neck bone carries part of the lower face in this rig
  const jawTop = headY + height * 0.012;
  const jawBottom = headY - height * 0.045;
  for (const lite of [false, true]) {
    const set = meshes.filter((m) => isLite(m) === lite && m.geometry.attributes.skinIndex && m.geometry.attributes.normal);
    if (!set.length) continue;
    // 1) rest-world positions, normals, local<-world linear maps and channel weights per vertex
    const per = set.map((m) => {
      const g = m.geometry;
      const pos = g.attributes.position;
      const nor = g.attributes.normal;
      const si = g.attributes.skinIndex;
      const sw = g.attributes.skinWeight;
      const n = pos.count;
      const P = new Float32Array(n * 3);
      const N = new Float32Array(n * 3);
      const Jinv = new Float32Array(n * 9);
      const W = new Float32Array(n * NC);
      const chOf = m.skeleton.bones.map((b) => BONE_CH[boneKey(b.name)] ?? null);
      const isHead = m.skeleton.bones.map((b) => /^(Head|HeadTop_End|LeftEye|RightEye)$/.test(boneKey(b.name)));
      const mw = new THREE.Matrix3().setFromMatrix4(m.matrixWorld);
      const o = new THREE.Vector3();
      const e = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      const J = new THREE.Matrix3();
      const Ji = new THREE.Matrix3();
      const v = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        // skinning is affine in the position: J = T(e_k) - T(0)
        o.set(0, 0, 0);
        m.applyBoneTransform(i, o);
        for (let k = 0; k < 3; k++) {
          e[k].set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
          m.applyBoneTransform(i, e[k]).sub(o).applyMatrix3(mw);
        }
        J.set(e[0].x, e[1].x, e[2].x, e[0].y, e[1].y, e[2].y, e[0].z, e[1].z, e[2].z);
        Ji.copy(J).invert();
        Jinv.set(Ji.elements, i * 9);
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        P[i * 3] = v.x;
        P[i * 3 + 1] = v.y;
        P[i * 3 + 2] = v.z;
        // normals go through the inverse transpose
        v.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(Ji.transpose()).normalize();
        N[i * 3] = v.x;
        N[i * 3 + 1] = v.y;
        N[i * 3 + 2] = v.z;
        let wHead = 0;
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k);
          if (!w) continue;
          if (isHead[si.getComponent(i, k)]) wHead += w;
          const c = chOf[si.getComponent(i, k)];
          if (!c) continue;
          for (let ch = 0; ch < NC; ch++) W[i * NC + ch] += w * (c[CH[ch]] ?? 0);
        }
        const t = THREE.MathUtils.clamp((jawTop - P[i * 3 + 1]) / (jawTop - jawBottom), 0, 1);
        const fade = Math.pow(1 - wHead, 3) * t * t * (3 - 2 * t);
        for (let ch = 0; ch < NC; ch++) W[i * NC + ch] *= fade;
      }
      return { m, n, P, N, Jinv, W };
    });
    // 2) seam smoothing: vertices at the same spot (across parts) share one normal and one weight
    const q = unit * 0.0015;
    const groups = new Map<string, { n: THREE.Vector3; w: Float32Array; c: number }>();
    const key = (P: Float32Array, i: number) => `${Math.round(P[i * 3] / q)},${Math.round(P[i * 3 + 1] / q)},${Math.round(P[i * 3 + 2] / q)}`;
    for (const d of per) {
      for (let i = 0; i < d.n; i++) {
        const k = key(d.P, i);
        let gr = groups.get(k);
        if (!gr) groups.set(k, (gr = { n: new THREE.Vector3(), w: new Float32Array(NC), c: 0 }));
        gr.n.x += d.N[i * 3];
        gr.n.y += d.N[i * 3 + 1];
        gr.n.z += d.N[i * 3 + 2];
        for (let ch = 0; ch < NC; ch++) gr.w[ch] += d.W[i * NC + ch];
        gr.c++;
      }
    }
    // 3) local-space offset per channel: Jinv * (normal * weight)
    const v = new THREE.Vector3();
    const Ji = new THREE.Matrix3();
    for (const d of per) {
      const f = new Float32Array(d.n * 3 * NC);
      for (let i = 0; i < d.n; i++) {
        const gr = groups.get(key(d.P, i))!;
        const nn = gr.n.lengthSq() > 1e-12 ? gr.n.clone().normalize() : v.set(d.N[i * 3], d.N[i * 3 + 1], d.N[i * 3 + 2]).clone();
        // flatten the push on the soles/top of the head direction a little: muscle grows outwards
        nn.y *= 0.6;
        Ji.fromArray(d.Jinv, i * 9);
        for (let ch = 0; ch < NC; ch++) {
          const w = gr.w[ch] / gr.c;
          if (w < 1e-4) continue;
          v.copy(nn).multiplyScalar(w * unit).applyMatrix3(Ji);
          f.set([v.x, v.y, v.z], (i * NC + ch) * 3);
        }
      }
      (d.m.geometry.userData as { muscle?: Fields }).muscle = { f };
    }
  }
}

const cache = new Map<string, THREE.BufferGeometry>();
let ids = 0;
const geoId = new WeakMap<THREE.BufferGeometry, number>();

/** the template geometry with this build's muscle added (shared by every player with the same build) */
/** dev: how many builds were made and their vertex arrays' size */
export const muscleStats = () => ({ builds: cache.size, mb: [...cache.values()].reduce((a, g) => a + (g.attributes.position.array as Float32Array).byteLength, 0) / 1e6 });

export function builtGeometry(geo: THREE.BufferGeometry, build: Build): THREE.BufferGeometry {
  const fields = (geo.userData as { muscle?: Fields }).muscle;
  if (!fields) return geo;
  let id = geoId.get(geo);
  if (id === undefined) geoId.set(geo, (id = ids++));
  const amounts = CH.map((c) => Math.round(build[c] * 2000) / 2000); // half-millimetre steps
  const k = `${id}|${amounts.join(',')}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const pos = geo.attributes.position;
  const out = new Float32Array(pos.count * 3);
  const f = fields.f;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    for (let ch = 0; ch < NC; ch++) {
      const a = amounts[ch];
      if (!a) continue;
      const o = (i * NC + ch) * 3;
      x += f[o] * a;
      y += f[o + 1] * a;
      z += f[o + 2] * a;
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  // share everything but the positions
  const g = new THREE.BufferGeometry();
  g.setIndex(geo.index);
  for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, name === 'position' ? new THREE.BufferAttribute(out, 3) : attr);
  for (const gr of geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.userData = geo.userData;
  g.boundingSphere = geo.boundingSphere;
  g.boundingBox = geo.boundingBox;
  cache.set(k, g);
  return g;
}

/**
 * Builds by position: tight five biggest, back row big, backs athletic, scrum-half smallest.
 * `size` is the player's own size multiplier (1 = average for his position).
 */
export function buildFor(num: number, forward: boolean, size = 1): Build {
  let b: Build;
  if (forward && num <= 5) b = { chest: 0.034, shoulders: 0.036, neck: 0.024, arms: 0.024, thighs: 0.03 };
  else if (forward) b = { chest: 0.028, shoulders: 0.03, neck: 0.018, arms: 0.021, thighs: 0.026 };
  else if (num === 9) b = { chest: 0.014, shoulders: 0.014, neck: 0.01, arms: 0.012, thighs: 0.016 };
  else if (num === 12 || num === 13) b = { chest: 0.023, shoulders: 0.024, neck: 0.016, arms: 0.018, thighs: 0.022 };
  else b = { chest: 0.019, shoulders: 0.02, neck: 0.013, arms: 0.015, thighs: 0.02 };
  // a few size steps only, so a match shares a handful of cached builds
  const k = Math.round(Math.max(0.6, 1 + (size - 1) * 3) * 8) / 8;
  for (const c of CH) b[c] *= k;
  return b;
}
