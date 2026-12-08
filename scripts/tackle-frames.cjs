// Frame-by-frame tackle captures (every 50 ms of game time) with a side-on close camera.
// Staged in a real match: a running CPU (France) carrier, an Ireland defender placed for each type.
// Kinds: front, side, dive, broken, gang, big, ruck. The outcome is forced with the dev-only
// eng.devTackle ('make' | 'break' | 'big'); everything else is the normal engine.
// Usage (dev server on 127.0.0.1:5295): node scripts/tackle-frames.cjs <tag> <outDir> [kinds]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const [tag, outDir, kindsArg = 'front,side,dive,broken,gang,big,ruck'] = process.argv.slice(2);
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const kind of kindsArg.split(',')) {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (await run(b, kind, attempt)) break;
    }
  }
  await b.close();

  async function run(b, kind, attempt) {
    const ctx = await b.newContext({ viewport: { width: 960, height: 540 } });
    await ctx.addInitScript(() => {
      sessionStorage.setItem('tl-install-tip', '1');
      localStorage.setItem('tl-update-day', '1');
      localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'medium' }, tutorial: { done: true, offered: true } }));
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    await p.goto(`http://127.0.0.1:${process.env.PORT || 5295}/?device=iphone&devmatch=IRE&opp=FRA&diff=easy&seed=${31 + attempt}`);
    await p.waitForFunction(() => window.__engine && window.__engine.asset, null, { timeout: 180000 });
    await p.getByText('Kick off', { exact: false }).first().waitFor({ timeout: 90000 });
    await p.waitForTimeout(1200);
    await p.getByText('Kick off', { exact: false }).first().click().catch(() => {});
    await p.evaluate(() => { window.__engine.simBot = true; });
    // open play, a France carrier running with room around him, away from the touchlines and try lines
    const found = await p.waitForFunction(() => {
      const e = window.__engine;
      const c = e.ball.carrier;
      if (e.phase !== 'play' || e.ball.state !== 'held' || !c || c.side !== 1 || e.atBaseT >= 0 || e.replay || c.state !== 'free') return false;
      if (Math.hypot(c.vx, c.vz) < 3.5 || Math.abs(c.z) > 22 || Math.abs(c.x) > 30) return false;
      return true;
    }, null, { timeout: 120000, polling: 50 }).then(() => true).catch(() => false);
    if (!found) { await ctx.close(); return false; }

    const meta = await p.evaluate((kind) => {
      const e = window.__engine;
      cancelAnimationFrame(e.raf);
      e.simBot = false;
      e.simAi = true;
      e.devTackle = kind === 'broken' ? 'break' : kind === 'big' ? 'big' : 'make';
      const c = e.ball.carrier;
      const sp = Math.hypot(c.vx, c.vz);
      // the carrier keeps a straight line at a steady jog for the capture
      const fx = c.vx / sp, fz = c.vz / sp;
      const nx = -fz, nz = fx; // carrier's left
      const v = 5;
      c.vx = fx * v; c.vz = fz * v;
      const defs = e.teams[0];
      const atk = e.teams[1].filter((o) => o !== c);
      const put = (o, x, z, vx = 0, vz = 0) => { o.x = x; o.z = z; o.vx = vx; o.vz = vz; o.tx = x; o.tz = z; o.state = 'free'; o.tackleCD = 0; o.visDx = 0; o.visDz = 0; o.heading = o.face = Math.atan2(vz || (c.z - z), vx || (c.x - x)); };
      // everyone else well clear (they jog back in, but not within the capture)
      defs.forEach((o, i) => put(o, c.x - fx * 22 + nx * (i - 7) * 3, c.z - fz * 22 + nz * (i - 7) * 3));
      atk.forEach((o, i) => put(o, c.x - fx * 16 + nx * (i - 7) * 3, c.z - fz * 16 + nz * (i - 7) * 3));
      const t = defs[6]; // the openside
      const mate = defs[5];
      const toward = (o, px, pz, s) => { const dx = px - o.x, dz = pz - o.z, d = Math.hypot(dx, dz) || 1; return [dx / d * s, dz / d * s]; };
      if (kind === 'side') {
        // coming across: both reach the same spot on the carrier's line at the same moment
        put(t, c.x + fx * 2.6 + nx * 2.6, c.z + fz * 2.6 + nz * 2.6);
        const [vx, vz] = toward(t, c.x + fx * 2.6, c.z + fz * 2.6, 5); put(t, t.x, t.z, vx, vz);
        e.controlled = t; // you press TACKLE as he comes across (1.7 m out)
      } else if (kind === 'dive') {
        put(t, c.x + fx * 3.4 + nx * 0.8, c.z + fz * 3.4 + nz * 0.8);
        const [vx, vz] = toward(t, c.x, c.z, 3); put(t, t.x, t.z, vx, vz);
        e.controlled = t;
      } else {
        put(t, c.x + fx * 3.4, c.z + fz * 3.4);
        const [vx, vz] = toward(t, c.x, c.z, kind === 'big' ? 6 : 4); put(t, t.x, t.z, vx, vz);
      }
      if (kind === 'gang') {
        put(mate, c.x + fx * 2.4 - nx * 2.2, c.z + fz * 2.4 - nz * 2.2);
        const [vx, vz] = toward(mate, c.x + fx * 2.4, c.z + fz * 2.4, 4); put(mate, mate.x, mate.z, vx, vz);
      }
      if (kind === 'ruck') {
        // support on both sides arriving at the breakdown
        put(atk[0], c.x - fx * 4 + nx * 1.5, c.z - fz * 4 + nz * 1.5, fx * 5, fz * 5);
        put(atk[1], c.x - fx * 5 - nx * 1.5, c.z - fz * 5 - nz * 1.5, fx * 5, fz * 5);
        put(atk[2], c.x - fx * 7, c.z - fz * 7, fx * 5, fz * 5);
        put(defs[5], c.x + fx * 6 + nx * 2.5, c.z + fz * 6 + nz * 2.5);
        put(defs[4], c.x + fx * 7 - nx * 2.5, c.z + fz * 7 - nz * 2.5);
      }
      if (kind !== 'dive' && kind !== 'side') e.controlled = defs[14];
      // side-on camera on the contact zone, fixed
      const mx = c.x + fx * 2.0, mz = c.z + fz * 2.0;
      window.__cam = { mx, mz, nx, nz };
      e.updateCamera = () => {
        const k = window.__cam;
        e.camera.position.set(k.mx + k.nx * 6.2, 1.7, k.mz + k.nz * 6.2);
        e.camera.lookAt(k.mx, 0.75, k.mz);
        e.camera.fov = 40;
        e.camera.updateProjectionMatrix();
      };
      const st = document.createElement('style');
      st.textContent = 'body * { visibility: hidden !important } canvas { visibility: visible !important }';
      document.head.appendChild(st);
      e.frame(1 / 60);
      if (kind === 'dive') e.handleAction({ type: 'dive' });
      window.__tk = { c, t };
      window.__press = kind === 'side';
      return { carrier: c.name, tackler: t.name, gap: +Math.hypot(t.x - c.x, t.z - c.z).toFixed(2) };
    }, kind);
    console.log(tag, kind, JSON.stringify(meta));
    const N = kind === 'ruck' ? 50 : 24;
    const log = [];
    for (let i = 0; i <= N; i++) {
      const info = await p.evaluate((i) => {
        const e = window.__engine;
        const { c, t } = window.__tk;
        if (i > 0) for (let k = 0; k < 3; k++) {
          if (window.__press && c.state === 'free' && Math.hypot(t.x - c.x, t.z - c.z) < 1.7) { window.__press = false; e.handleAction({ type: 'tackle' }); }
          e.frame(1 / 60);
        }
        const g = Math.hypot(t.x - c.x, t.z - c.z);
        return { gap: +g.toFixed(2), cs: c.state, ts: t.state, phase: e.phase, ball: e.ball.state, cfx: c.av.busy ?? '', tfx: t.av.busy ?? '' };
      }, i);
      log.push(info);
      await p.screenshot({ path: path.join(outDir, `${tag}-${kind}-${String(i * 50).padStart(4, '0')}.png`) });
    }
    fs.writeFileSync(path.join(outDir, `${tag}-${kind}.json`), JSON.stringify({ meta, log }, null, 1));
    await ctx.close();
    return true;
  }
})();
