import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
const dir = process.argv[2];
const L = new FBXLoader();
const files = process.argv.slice(3);
for (const f of files) {
  const buf = fs.readFileSync(dir + '/' + f);
  const o = L.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  const c = o.animations[0];
  const get = (s) => { let r; o.traverse(x => { if (x.name.endsWith(s)) r = x; }); return r; };
  const bones = { RH: get('RightHand'), LH: get('LeftHand'), RF: get('RightFoot'), LF: get('LeftFoot'), H: get('Hips'), Head: get('Head') };
  const mx = new THREE.AnimationMixer(o); mx.clipAction(c).play();
  const prev = {}; const rows = [];
  const N = Math.round(c.duration * 30);
  for (let i = 0; i <= N; i++) {
    mx.setTime(i / 30); o.updateMatrixWorld(true);
    const H = bones.H.getWorldPosition(new THREE.Vector3());
    const row = { t: i / 30, hy: H.y };
    for (const k of ['RH', 'LH', 'RF', 'LF', 'Head']) {
      const p = bones[k].getWorldPosition(new THREE.Vector3()).sub(new THREE.Vector3(H.x, 0, H.z));
      row[k + 'y'] = p.y;
      row[k + 'v'] = prev[k] ? p.distanceTo(prev[k]) * 30 : 0;
      prev[k] = p;
    }
    rows.push(row);
  }
  const top = (k) => rows.reduce((a, r) => (r[k] > a[k] ? r : a));
  const lowH = rows.reduce((a, r) => (r.hy < a.hy ? r : a));
  console.log(f.padEnd(26), 'dur', c.duration.toFixed(2), '| RH max v@', top('RHv').t.toFixed(2), top('RHv').RHv.toFixed(0), '| LH@', top('LHv').t.toFixed(2), '| RF@', top('RFv').t.toFixed(2), top('RFv').RFv.toFixed(0), '| LF@', top('LFv').t.toFixed(2), top('LFv').LFv.toFixed(0), '| lowHips@', lowH.t.toFixed(2), lowH.hy.toFixed(0), '| RHhigh@', top('RHy').t.toFixed(2), top('RHy').RHy.toFixed(0));
  if (process.env.TRACE === f) for (const r of rows.filter((_, i) => i % 3 === 0)) console.log(r.t.toFixed(2), 'hy', r.hy.toFixed(0), 'RHy', r.RHy.toFixed(0), 'RHv', r.RHv.toFixed(0), 'RFv', r.RFv.toFixed(0), 'LFv', r.LFv.toFixed(0), 'Heady', r.Heady.toFixed(0));
}
