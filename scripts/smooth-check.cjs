// Smoothness check: load time, main-thread freezes, and per-frame cost spread over a long stretch of bot play.
// Usage: node scripts/smooth-check.cjs <tag> <extraQuery> [seconds] [device]   (dev server on 127.0.0.1:5295)
const { chromium } = require('playwright');
(async () => {
  const [tag, extra = '', secs = '60', device = 'iphone'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    sessionStorage.setItem('tl-install-tip', '1');
    localStorage.setItem('tl-update-day', '1');
    localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'medium' }, tutorial: { done: true, offered: true } }));
    window.__long = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver|GPU stall|React DevTools/.test(m.text())) errs.push(m.type() + ' ' + m.text().slice(0, 160)); });
  const t0 = Date.now();
  await p.goto(`http://127.0.0.1:5295/?device=${device}&devmatch=IRE&opp=FRA&diff=hard&seed=7${extra}`);
  await p.waitForFunction(() => window.__engine && window.__engine.asset, null, { timeout: 180000 });
  const loadMs = Date.now() - t0;
  const loadLong = await p.evaluate(() => window.__long.slice());
  await p.waitForTimeout(3000);
  await p.getByText('Kick off', { exact: false }).first().click({ timeout: 60000 }).catch(() => {});
  const res = await p.evaluate((secs) => new Promise((done) => {
    const e = window.__engine;
    e.simBot = true;
    window.__long = [];
    const f0 = e.frame.bind(e);
    const ms = [];
    e.frame = (dt) => { const a = performance.now(); f0(dt); ms.push(performance.now() - a); };
    const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
    setTimeout(() => {
      e.frame = f0;
      const s = ms.slice(30).sort((a, b) => a - b); // skip the first half second
      const q = (x) => +s[Math.min(s.length - 1, Math.floor(s.length * x))].toFixed(2);
      done({
        frames: ms.length,
        avg: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1),
        over16: s.filter((x) => x > 16.7).length, over33: s.filter((x) => x > 33).length,
        heapMB: +(((performance.memory ? performance.memory.usedJSHeapSize : 0) - heap0) / 1e6).toFixed(1),
        long: window.__long.slice(0, 12), longCount: window.__long.length,
        score: document.body.innerText.match(/\d+\s*-\s*\d+/)?.[0],
      });
    }, secs * 1000);
  }), +secs);
  console.log(JSON.stringify({ tag, loadMs, loadLongMax: Math.max(0, ...loadLong.map((x) => x[1])), loadLongTotal: loadLong.reduce((a, x) => a + x[1], 0), ...res, errs: [...new Set(errs)].slice(0, 10) }));
  await b.close();
})();
