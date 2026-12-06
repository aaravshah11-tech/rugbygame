/**
 * Dev only (?animsheet): a contact sheet of the player animations, one row per action, a few
 * moments across each clip. ?noanims shows the built-in clips instead of the Mixamo ones (before/after).
 */
import * as THREE from 'three';
import { loadPlayerAsset, type AnimName } from './assets';
import { Avatar, makeTeamKit } from './avatar';
import { NATIONS } from '../../data/nations';

export async function runAnimSheet(host: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const names = (q.get('animsheet') || 'idle,jog,run,defend,passR,catchChest,catchHigh,punt,placeKick,grubber,tackleFront,tackleSide,hitFwd,hitBack,getupFront,scrumCrouch,base,dive,celebrate').split(',') as AnimName[];
  const cols = Number(q.get('cols') ?? 6);
  const cell = Number(q.get('cell') ?? 170);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const W = cell * cols + 110;
  const H = cell * names.length;
  renderer.setSize(W, H);
  renderer.setScissorTest(true);
  host.style.cssText = 'position:relative;background:#14203a';
  host.appendChild(renderer.domElement);
  const asset = await loadPlayerAsset(renderer);
  if (!asset) return;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#2a3a22', 1.6));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.2);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial({ color: '#3f7a3a' }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  // three-quarter view from the player's front-left
  cam.position.set(3.6, 1.5, 3.6);
  cam.lookAt(0, 0.75, 0);
  const team = makeTeamKit(NATIONS.find((n) => n.id === 'IRE')!.kit);
  const av = new Avatar(asset, team, { num: 10, forward: false, skin: 1, hair: 1, scrumCap: false });
  scene.add(av.root);
  const mixer = (av as unknown as { mixer: THREE.AnimationMixer }).mixer;
  // "tackleFront+hitBack": a ball carrier running into the tackler, lined up the way the engine does
  // it at contact (tackler's shoulder on the carrier's hips, 0.55 m apart, square on)
  const carrier = new Avatar(asset, makeTeamKit(NATIONS.find((n) => n.id === 'FRA')!.kit), { num: 12, forward: false, skin: 3, hair: 2, scrumCap: false });
  const cMixer = (carrier as unknown as { mixer: THREE.AnimationMixer }).mixer;
  carrier.root.position.set(0, 0, 0.55);
  carrier.root.rotation.y = Math.PI;
  av.update(0);
  av.root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(av.root);
  const h = Math.max(1, bb.max.y - bb.min.y);
  cam.position.set(h * 1.9, h * 0.75, h * 1.9);
  cam.lookAt(0, h * 0.42, 0);
  console.log('sheet height', h.toFixed(2), 'av.height', av.height);
  const labels: string[] = [];
  names.forEach((full, r) => {
    const [name, partner] = full.split('+') as [AnimName, AnimName | undefined];
    const clip = asset.clips.get(name);
    const pClip = partner ? asset.clips.get(partner) : null;
    if (pClip) scene.add(carrier.root);
    else scene.remove(carrier.root);
    labels.push(`<div style="position:absolute;left:6px;top:${r * cell + 6}px;color:#dfd6ae;font:600 13px Inter,sans-serif">${full}<br><small style="color:#9aa">${clip ? clip.duration.toFixed(2) + 's' : 'missing'}</small></div>`);
    if (!clip) return;
    for (let c = 0; c < cols; c++) {
      mixer.stopAllAction();
      const a = mixer.clipAction(clip);
      a.reset().play();
      const t = (clip.duration * c) / Math.max(1, cols - 1) * 0.999;
      mixer.setTime(t);
      av.update(0);
      if (pClip) {
        // the carrier is hit when the tackler's run blends into the drive (~0.25 s in)
        cMixer.stopAllAction();
        cMixer.clipAction(pClip).reset().play();
        cMixer.setTime(Math.max(0, Math.min(pClip.duration * 0.999, t - 0.22)));
        carrier.update(0);
      }
      av.root.updateMatrixWorld(true);
      const x = 110 + c * cell;
      const y = H - (r + 1) * cell;
      renderer.setViewport(x, y, cell, cell);
      renderer.setScissor(x, y, cell, cell);
      renderer.setClearColor(r % 2 ? '#1a2846' : '#16223e');
      renderer.clear();
      renderer.render(scene, cam);
    }
  });
  host.insertAdjacentHTML('beforeend', labels.join(''));
  (window as unknown as { __sheetDone: boolean }).__sheetDone = true;
}
