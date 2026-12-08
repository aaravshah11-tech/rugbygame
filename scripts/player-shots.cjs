// Close-ups of the player models: squad lineup, forwards vs backs, a scrum-cap head, and a normal match view.
// usage: node scripts/player-shots.cjs <tag> <outDir>   (dev server on 127.0.0.1:5295)
const { chromium } = require('playwright');
const path = require('path');
const [tag = 'shot', out = '.'] = process.argv.slice(2);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    sessionStorage.setItem('tl-install-tip', '1');
    localStorage.setItem('tl-update-day', '1');
    localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'high' }, tutorial: { done: true, offered: true } }));
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));

  // ---- squad viewer (Ireland), all facing the camera, no turntable
  await p.goto('http://127.0.0.1:5295/?device=iphone&screen=viewer&still&close&line');
  await p.waitForFunction(() => window.__squad && window.__squad.players && window.__squad.players.length === 15, null, { timeout: 180000 });
  await p.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' });
  await p.waitForTimeout(1500);
  const shot = async (name, cam) => {
    await p.evaluate((c) => {
      const s = window.__squad;
      s.camera.position.set(c[0], c[1], c[2]);
      s.camera.lookAt(c[3], c[4], c[5]);
      s.camera.fov = c[6] || 30;
      s.camera.updateProjectionMatrix();
    }, cam);
    await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(out, `${tag}-${name}.png`) });
  };
  // the whole squad in one row, 1 (left) to 15 (right): x = (num - 8) * 1.25
  const X = (n) => (n - 8) * 1.25;
  await shot('squad', [0, 1.25, 13.5, 0, 0.95, 0, 42]);
  // tight five (1-5)
  await shot('tight5', [X(3), 1.15, 4.6, X(3), 1.0, 0, 42]);
  // back row next to the backs: 6, 7, 8 | 9, 10, 11
  await shot('fwd-backs', [X(8.5), 1.15, 5.4, X(8.5), 1.0, 0, 42]);
  // the hooker (2) in a scrum cap: head and shoulders, three-quarter view
  await shot('cap', [X(2) + 0.5, 1.72, 1.3, X(2), 1.62, 0, 24]);

  // ---- a normal match view
  await p.goto('http://127.0.0.1:5295/?device=iphone&devmatch=IRE&opp=FRA&diff=easy&seed=7');
  await p.waitForFunction(() => window.__engine && window.__engine.asset, null, { timeout: 180000 });
  await p.getByText('Kick off', { exact: false }).first().waitFor({ timeout: 90000 });
  await p.waitForTimeout(1200);
  await p.getByText('Kick off', { exact: false }).first().click().catch(() => {});
  await p.evaluate(() => { window.__engine.simBot = true; });
  await p.waitForFunction(() => { const e = window.__engine; return e.ball && e.ball.carrier && e.phase === 'play' && e.clock > 25; }, null, { timeout: 120000 }).catch(() => {});
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(out, `${tag}-match.png`) });
  console.log(tag, 'done');
  await b.close();
})();
