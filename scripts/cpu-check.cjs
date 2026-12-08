// Game-side CPU cost per frame (simulation, AI, animation, bone matrices) with the GPU draw skipped, over
// many frames of bot play: shows real hitches without the noise of a software renderer.
// Usage: node scripts/cpu-check.cjs <tag> <extraQuery> [frames]
const { chromium } = require('playwright');
(async () => {
  const [tag, extra = '', N = '3600'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } });
  await ctx.addInitScript(() => { sessionStorage.setItem('tl-install-tip', '1'); localStorage.setItem('tl-update-day', '1');
    localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'medium' }, tutorial: { done: true, offered: true } })); });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${process.env.PORT || 5295}/?device=iphone&devmatch=IRE&opp=FRA&diff=hard&seed=11${extra}`);
  await p.waitForFunction(() => window.__engine && window.__engine.asset, null, { timeout: 180000 });
  await p.waitForTimeout(3000);
  await p.getByText('Kick off', { exact: false }).first().click({ timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(500);
  const r = await p.evaluate((N) => new Promise((done) => {
    const e = window.__engine;
    e.simBot = true;
    cancelAnimationFrame(e.raf);
    const R = e.renderer;
    // CPU side of a draw only: world matrices + bone matrices of visible skinned meshes
    R.render = (scene) => {
      scene.updateMatrixWorld();
      scene.traverseVisible((o) => { if (o.isSkinnedMesh) o.skeleton.update(); });
    };
    const ms = [];
    const spikes = [];
    let i = 0;
    const step = () => {
      for (let k = 0; k < 60 && i < N; k++, i++) {
        const a = performance.now();
        e.frame(1 / 60);
        const d = performance.now() - a;
        ms.push(d);
        if (d > 8) spikes.push([i, +d.toFixed(1), (document.querySelector('.hud-banner, .phase, [class*=banner]')?.textContent || '').slice(0, 30)]);
      }
      if (i < N) setTimeout(step, 0);
      else {
        const s = ms.slice(60).sort((a, b) => a - b);
        const q = (x) => +s[Math.min(s.length - 1, Math.floor(s.length * x))].toFixed(2);
        done({ frames: ms.length, avg: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), over8: s.filter((x) => x > 8).length, over16: s.filter((x) => x > 16.7).length, spikes: spikes.slice(0, 15), text: document.body.innerText.slice(0, 80).replace(/\n/g, ' ') });
      }
    };
    step();
  }), +N);
  console.log(JSON.stringify({ tag, ...r, errs }));
  await b.close();
})();
