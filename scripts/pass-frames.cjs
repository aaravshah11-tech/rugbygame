// Frame-by-frame pass captures: a running carrier passes left, right and long; a close camera follows
// and a frame is taken every 50 ms of game time. Writes <out>/<tag>-<kind>.png contact sheets.
// Usage (dev server on 127.0.0.1:5295): node scripts/pass-frames.cjs <tag> <outDir> [kinds=left,right,long]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const [tag, outDir, kindsArg = 'left,right,long'] = process.argv.slice(2);
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const kind of kindsArg.split(',')) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const ok = await run(b, kind, attempt);
      if (ok) break;
    }
  }
  await b.close();

  async function run(b, kind, attempt) {
    const ctx = await b.newContext({ viewport: { width: 960, height: 540 } });
    await ctx.addInitScript((CLOSE) => {
      sessionStorage.setItem('tl-install-tip', '1');
      window.__close = CLOSE;
      localStorage.setItem('tl-update-day', '1');
      localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'medium' }, tutorial: { done: true, offered: true } }));
    }, !!process.env.CLOSE);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    await p.goto(`http://127.0.0.1:5295/?device=iphone&devmatch=IRE&opp=FRA&diff=easy&seed=${21 + attempt}`);
    await p.waitForFunction(() => window.__engine && window.__engine.asset, null, { timeout: 180000 });
    await p.getByText('Kick off', { exact: false }).first().waitFor({ timeout: 90000 });
    await p.waitForTimeout(1200);
    await p.getByText('Kick off', { exact: false }).first().click().catch(() => {});
    await p.evaluate(() => { window.__engine.simBot = true; });
    // wait for open play with a running side-0 carrier who has a receiver on the needed side
    const found = await p.waitForFunction((kind) => {
      const e = window.__engine;
      const b = e.ball;
      const c = b.carrier;
      if (e.phase !== 'play' || b.state !== 'held' || !c || c.side !== 0 || e.atBaseT >= 0 || e.replay) return false;
      if (Math.hypot(c.vx, c.vz) < 3.5) return false;
      const sLeft = -Math.sign(Math.cos(c.face)) || 1;
      const s = kind === 'right' ? -sLeft : sLeft;
      const long = kind === 'long';
      const t = e.passTarget(c, s, long);
      if (!t) return false;
      const d = Math.hypot(t.x - c.x, t.z - c.z);
      if (long ? d < 11 : d < 4 || d > 11) return false;
      window.__passSetup = { s, long, t };
      return true;
    }, kind, { timeout: 90000, polling: 50 }).then(() => true).catch(() => false);
    if (!found) { await ctx.close(); return false; }
    const meta = await p.evaluate(() => {
      const e = window.__engine;
      cancelAnimationFrame(e.raf);
      e.simBot = false; // nobody else decides anything mid-capture
      e.simAi = true;
      const c = e.ball.carrier;
      const { long, t: target } = window.__passSetup;
      const d = Math.sign(Math.cos(c.face)) || 1;
      // close follow camera: behind the passer, raised, framing passer and receiver
            const span = Math.hypot(target.x - c.x, target.z - c.z);
      window.__cam = { c, target, d, span, face: c.face, close: window.__close };
      e.updateCamera = () => {
        const k = window.__cam;
        // fixed heading (the passer's at the moment of the pass); in front of the passer, on the side
        // away from the receiver, looking back across him, following him down the pitch
        const fx = Math.cos(k.face), fz = Math.sin(k.face);
        const rx = k.target.x - k.c.x, rz = k.target.z - k.c.z;
        const rl = Math.hypot(rx, rz) || 1;
        const ux = rx / rl, uz = rz / rl;
        if (k.close) {
          // verification view: tight on the passer, front-three-quarter from the side away from the receiver
          e.camera.position.set(k.c.x + fx * 2.3 - ux * 1.3, 1.45, k.c.z + fz * 2.3 - uz * 1.3);
          e.camera.lookAt(k.c.x + ux * 0.3, 1.0, k.c.z + uz * 0.3);
          e.camera.fov = 40;
          e.camera.updateProjectionMatrix();
          return;
        }
        const near = 3.2 + k.span * 0.22;
        const side = 1.6 + k.span * 0.12;
        e.camera.position.set(k.c.x + fx * near - ux * side, 1.65 + k.span * 0.05, k.c.z + fz * near - uz * side);
        e.camera.lookAt(k.c.x + rx * 0.32, 1.05, k.c.z + rz * 0.32);
        e.camera.fov = 46;
        e.camera.updateProjectionMatrix();
      };
      // hide the HUD: only the 3D view
      const st = document.createElement('style');
      st.textContent = 'body * { visibility: hidden !important } canvas { visibility: visible !important }';
      document.head.appendChild(st);
      e.frame(1 / 60);
      const ok = e.doPass(c, long, 0, false, target);
      window.__t0 = performance.now();
      return { ok, passer: c.name, receiver: target.name, span: +span.toFixed(1), speed: +Math.hypot(c.vx, c.vz).toFixed(2) };
    });
    console.log(tag, kind, JSON.stringify(meta));
    const frames = [];
    const speeds = [];
    for (let i = 0; i <= 20; i++) {
      const info = await p.evaluate((i) => {
        const e = window.__engine;
        if (i > 0) for (let k = 0; k < 3; k++) e.frame(1 / 60);
        const c = window.__cam.c;
        return { v: +Math.hypot(c.vx, c.vz).toFixed(2), st: e.ball.state, by: +e.ballMesh.position.y.toFixed(2), carrier: e.ball.carrier?.name ?? '' };
      }, i);
      speeds.push(info);
      const f = path.join(outDir, `${tag}-${kind}-${String(i * 50).padStart(4, '0')}.png`);
      await p.screenshot({ path: f });
      frames.push(f);
    }
    fs.writeFileSync(path.join(outDir, `${tag}-${kind}.json`), JSON.stringify({ meta, speeds }, null, 1));
    await ctx.close();
    return true;
  }
})();
