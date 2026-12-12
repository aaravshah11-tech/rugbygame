// Screenshots of every main screen + a match at 844x390 (iPhone landscape).
// Usage: node scripts/screens.cjs <outDir> [screens] (dev server on 127.0.0.1:5295 or $PORT)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = `http://127.0.0.1:${process.env.PORT || 5295}/`;
const ALL = ['menu', 'quick', 'ut', 'online', 'setplays', 'six', 'rumble', 'locker', 'challenges', 'worldcup', 'training', 'kicking', 'settings', 'career', 'pass', 'collection', 'match'];
(async () => {
  const [out, list = ALL.join(',')] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const s of list.split(',')) {
    const ctx = await b.newContext({ viewport: { width: +(process.env.W || 844), height: +(process.env.H || 390) }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => {
      sessionStorage.setItem('tl-install-tip', '1');
      localStorage.setItem('tl-update-day', '1');
      localStorage.setItem('tl-s2-launch', '1');
      localStorage.setItem('tl-daily-auto', new Date().toISOString().slice(0, 10));
      if (!localStorage.getItem('tl-achievements')) localStorage.setItem('tl-achievements', JSON.stringify({ counters: { tutorial: 1 }, unlocked: { tutorial: 3 } }));
      if (!localStorage.getItem('tryline.profile.v1'))
        localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'medium' }, tutorial: { done: true, offered: true } }));
    });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    try {
      if (s === 'match') {
        await p.goto(`${BASE}?device=iphone&fast${process.env.Q || ""}&devmatch=IRE&opp=FRA&seed=5`);
        await p.waitForFunction(() => window.__engine && window.__engine.asset, null, { timeout: 180000 });
        // past the line-up / walkout card, into open play
        for (let k = 0; k < 6; k++) {
          await p.waitForTimeout(1500);
          const btn = p.getByRole('button', { name: /kick off/i }).first();
          if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {});
          else await p.mouse.click(422, 300).catch(() => {});
          if (await p.evaluate(() => window.__engine.phase === 'play' || window.__engine.phase === 'kickoff').catch(() => false)) break;
        }
        await p.evaluate(() => { window.__engine.simBot = true; });
        await p.waitForFunction(() => window.__engine.phase === 'play', null, { timeout: 60000 }).catch(() => {});
        await p.waitForTimeout(6000);
      } else if (s === 'menu') {
        await p.goto(`${BASE}?device=iphone&fast${process.env.Q || ""}`);
        await p.waitForTimeout(7000);
      } else {
        await p.goto(`${BASE}?device=iphone&fast${process.env.Q || ""}&screen=${s}`);
        await p.waitForTimeout(5000);
      }
      await p.screenshot({ path: path.join(out, `${s}.png`) });
      console.log(s, errs.length ? 'ERR ' + errs[0] : 'ok');
    } catch (e) {
      console.log(s, 'FAIL', e.message.split('\n')[0]);
    }
    await ctx.close();
  }
  await b.close();
})();
