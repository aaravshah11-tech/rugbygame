/** Christmas challenges in the engine: Snowball Kick (moving snowmen) and Present Run (60 s). */
import * as THREE from 'three';
import type { MatchEngine } from '../engine';
import { FIELD } from '../field';
import { audio } from '../../util/audio';
import { dist } from './shared';

function snowman(): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f4f7fa', roughness: 0.9 });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), white);
  b1.position.y = 0.7;
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 10), white);
  b2.position.y = 1.65;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 8), new THREE.MeshStandardMaterial({ color: '#eb8f48' }));
  nose.rotation.z = Math.PI / 2;
  nose.position.set(-0.5, 1.68, 0);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 12), new THREE.MeshStandardMaterial({ color: '#1e2640' }));
  hat.position.y = 2.2;
  g.add(b1, b2, nose, hat);
  return g;
}

function clear(eng: MatchEngine) {
  const x = eng.xmas;
  if (!x) return;
  for (const s of x.snowmen) eng.scene.remove(s.g);
  for (const p of x.presents) eng.scene.remove(p.m);
  eng.xmas = null;
}

/** called by drillNext for the two Christmas drills */
export function xmasDrillNext(eng: MatchEngine, first: boolean): boolean {
  const d = eng.cfg.drill;
  if (d !== 'snowball' && d !== 'presents') return false;
  if (d === 'snowball') {
    const KICKS = 6;
    if (!first && eng.drillCount >= KICKS) {
      clear(eng);
      eng.finishDrill(KICKS * 2);
      return true;
    }
    if (first) {
      clear(eng);
      eng.xmas = { snowmen: [], presents: [], t: 0, total: KICKS * 2 };
      for (let i = 0; i < 3; i++) {
        const g = snowman();
        eng.scene.add(g);
        eng.xmas.snowmen.push({ g, z0: (i - 1) * 6, speed: 0.6 + i * 0.35, alive: true });
      }
    }
    for (const s of eng.xmas!.snowmen) (s.alive = true), (s.g.visible = true);
    eng.emit({ type: 'drill', text: 'Snowball Kick: hit the moving snowmen behind the posts (2 points each)', progress: `Kick ${eng.drillCount + 1} / ${KICKS} · ${eng.drillScore} pts` });
    const spots: [number, number][] = [[30, 0], [28, 10], [26, -12], [32, 6], [24, -4], [30, 16]];
    const [x, z] = spots[eng.drillCount % spots.length];
    eng.setupPlaceKick(0, 'drill', x, z);
    return true;
  }
  // Present Run
  if (!first) return true; // one 60-second run
  clear(eng);
  eng.teams[1].forEach((p) => {
    p.state = 'off';
    eng.place(p, 0, 90);
  });
  eng.teams[0].forEach((p, i) => {
    p.state = i === 9 ? 'free' : 'off';
    eng.place(p, i === 9 ? -30 : 0, i === 9 ? 0 : 90);
  });
  const runner = eng.teams[0][9];
  eng.giveBall(runner);
  eng.phase = 'play';
  eng.controlled = runner;
  const N = 14;
  eng.xmas = { snowmen: [], presents: [], t: 60, total: N };
  const cols = ['#c8102e', '#1f7a3a', '#eb8f48', '#dfd6ae', '#2f7bff'];
  for (let i = 0; i < N; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.6 }));
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.84, 0.16), new THREE.MeshStandardMaterial({ color: '#ffd23f' }));
    m.add(ribbon);
    const x = -38 + Math.random() * 76;
    const z = (Math.random() - 0.5) * (FIELD.halfW * 1.7);
    m.position.set(x, 0.45, z);
    eng.scene.add(m);
    eng.xmas.presents.push({ m, x, z });
  }
  eng.emit({ type: 'drill', text: 'Present Run: grab every present you can in 60 seconds!', progress: `0 / ${N} · 60s` });
  return true;
}

/** per frame: snowmen shuffle and get hit; presents get collected; the clock runs */
export function xmasTick(eng: MatchEngine, dt: number) {
  const x = eng.xmas;
  if (!x) return;
  for (const s of x.snowmen) {
    const z = s.z0 + Math.sin(eng.time * s.speed + s.z0) * 9;
    s.g.position.set(FIELD.tryX + 4, 0, z);
    s.g.rotation.y = Math.PI;
    const b = eng.ball;
    if (s.alive && (b.state === 'air' || b.state === 'ground') && dist(b.x, b.z, FIELD.tryX + 4, z) < 1.4 && b.y < 2.6) {
      s.alive = false;
      s.g.visible = false;
      eng.drillScore += 2;
      eng.particles.puff(FIELD.tryX + 4, 1.2, z, 1, 1, 1, 60, 4, 0.5, 1);
      eng.pop('SNOWMAN HIT! +2', 'big');
      audio.cheer(0.8);
    }
  }
  if (x.presents.length || eng.cfg.drill === 'presents') {
    x.t -= dt;
    const r = eng.controlled;
    for (const p of [...x.presents]) {
      p.m.rotation.y += dt * 1.5;
      if (r && dist(r.x, r.z, p.x, p.z) < 1.5) {
        eng.scene.remove(p.m);
        x.presents.splice(x.presents.indexOf(p), 1);
        eng.drillScore++;
        audio.coin();
        eng.particles.confetti(p.x, p.z, ['#c8102e', '#1f7a3a', '#ffd23f']);
      }
    }
    eng.emit({ type: 'drill', text: 'Present Run: grab every present you can!', progress: `${eng.drillScore} / ${x.total} · ${Math.max(0, Math.ceil(x.t))}s` });
    if (x.t <= 0 || !x.presents.length) {
      const total = x.total;
      clear(eng);
      eng.phase = 'dead';
      eng.finishDrill(total);
    }
  }
}
