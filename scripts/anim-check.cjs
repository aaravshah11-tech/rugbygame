// in-match captures + frame cost, with (default) or without (?noanims) the Mixamo clips
const { chromium } = require('playwright');
(async () => {
  const [tag, extra, outDir] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    sessionStorage.setItem('tl-install-tip', '1');
    localStorage.setItem('tl-update-day', '1');
    localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'medium' }, tutorial: { done: true, offered: true } }));
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(`http://127.0.0.1:5295/?device=iphone&devmatch=IRE&opp=FRA&diff=hard&seed=3${extra}`);
  await p.waitForFunction(() => window.__engine && window.__engine.asset, null, { timeout: 120000 });
  await p.waitForTimeout(4000);
  await p.getByText('Kick off', { exact: false }).first().click({ timeout: 60000 }).catch(() => {});
  await p.evaluate(() => { const e = window.__engine; e.simBot = true; });
  // play on with the bot until mid-phase; grab a few frames
  const shots = [5, 9, 13, 17, 21, 25];
  let t0 = 0;
  for (const s of shots) {
    await p.waitForTimeout((s - t0) * 1000);
    t0 = s;
    await p.screenshot({ path: `${outDir}/${tag}-${s}s.png` });
  }
  // engine + animation cost per frame (CPU, excludes the software GPU)
  const cost = await p.evaluate(() => new Promise((res) => {
    const e = window.__engine;
    const r0 = e.render.bind(e);
    let n = 0, tot = 0, anim = 0;
    const tStart = performance.now();
    e.render = (dt) => { const a = performance.now(); r0(dt); anim += performance.now() - a; };
    const loop = () => {
      const a = performance.now();
      e.frame(1 / 60);
      tot += performance.now() - a; n++;
      if (n < 240) setTimeout(loop, 0); else res({ frameMs: tot / n, renderSyncMs: anim / n, wall: performance.now() - tStart });
    };
    cancelAnimationFrame(e.raf);
    loop();
  }));
  console.log(tag, JSON.stringify(cost));
  await b.close();
})();
