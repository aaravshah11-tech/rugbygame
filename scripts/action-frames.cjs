// Frame-by-frame captures (every 50 ms of game time) of real match actions: pass, tackle, ruck,
// scrum, lineout, kick, try. The match plays AI v AI headless (no rendering) until the action
// starts, then each 50 ms step is rendered with a close follow camera and saved.
// Usage: PORT=5295 node scripts/action-frames.cjs <tag> <outDir> [kinds]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const FRAMES = { pass: 24, tackle: 30, ruck: 44, scrum: 80, lineout: 64, kick: 44, try: 40 };
const DIST = { pass: 8, tackle: 7, ruck: 8, scrum: 11, lineout: 13, kick: 12, try: 10 };
(async () => {
  const [tag, outDir, kindsArg = Object.keys(FRAMES).join(',')] = process.argv.slice(2);
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const kind of kindsArg.split(',')) {
    let ok = false;
    for (let attempt = 0; attempt < 4 && !ok; attempt++) ok = await run(b, kind, attempt).catch((e) => (console.log(kind, 'error', e.message), false));
    console.log(tag, kind, ok ? 'ok' : 'FAILED');
  }
  await b.close();

  async function run(b, kind, attempt) {
    const ctx = await b.newContext({ viewport: { width: 960, height: 540 } });
    await ctx.addInitScript(() => {
      sessionStorage.setItem('tl-install-tip', '1');
      localStorage.setItem('tl-update-day', '1');
      localStorage.setItem('tl-s2-launch', '1');
      localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'medium' }, tutorial: { done: true, offered: true } }));
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    await p.goto(`http://127.0.0.1:${process.env.PORT || 5295}/?device=iphone&fast&devmatch=IRE&opp=FRA&diff=medium&seed=${41 + attempt * 7}`);
    await p.waitForFunction(() => window.__engine && window.__engine.asset && window.__engine.players?.length, null, { timeout: 180000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { const e = window.__engine; e.simBot = true; e.simAi = true; e.introHeld = false; e.introT = 0; e.skipIntro(); });
    // play on in real time (AI v AI, fast clock); the moment the action starts the loop is frozen
    await p.evaluate((kind) => {
      const e = window.__engine;
      e.simBot = true;
      e.simAi = true;
      const W = (window.__w = { trig: false, scored: false });
      const stop = () => {
        if (W.trig) return;
        W.trig = true;
        cancelAnimationFrame(e.raf);
        e.raf = 0;
      };
      const wrap = (name, test) => {
        const f = e[name].bind(e);
        e[name] = (...a) => {
          const ph = e.phase;
          const r = f(...a);
          if (!W.trig && test(a, r, ph)) stop();
          return r;
        };
      };
      if (kind === 'pass') wrap('doPass', (a, r) => r && e.phase === 'play' && !e.replay && e.atBaseT < 0);
      if (kind === 'tackle') wrap('startTackle', () => e.phase === 'play' && !e.replay);
      if (kind === 'kick') wrap('kickTo', (a, r, ph) => ph === 'play' && !e.replay);
      const st = e.scoreTry.bind(e);
      e.scoreTry = (c) => ((W.scored = true), st(c));
      let last = e.phase;
      const fr = e.frame.bind(e);
      e.frame = (dt) => {
        fr(dt);
        if (W.trig || e.replay) return;
        if ((kind === 'ruck' || kind === 'scrum' || kind === 'lineout') && e.phase === kind && last !== kind) stop();
        if (kind === 'try') {
          const c = e.ball.carrier;
          if (e.phase === 'play' && c && e.ball.state === 'held' && Math.abs(c.x) > 43) stop();
        }
        last = e.phase;
      };
      const emit = e.emit.bind(e);
      e.emit = (ev) => {
        if (ev.type === 'penalty') e.after(0.8, () => ev.resolve(ev.canKick ? 'goal' : 'touch'));
        else if (ev.type === 'placekick') e.after(1, () => e.shootPlaceKick(0, 0.6, 0, 0));
        else if (ev.type === 'minigame' && ev.req.blocking) {
          if (ev.req.onPick) ev.req.onPick('middle');
          e.after(0.6, () => ev.req.resolve(0.7));
        } else if (ev.type === 'halftime') e.after(0.5, () => e.continueSecondHalf());
        return emit(ev);
      };
    }, kind);
    if (kind === 'scrum') {
      // a knock-on may not come in time: after 20 s of play, force one
      await p.waitForTimeout(20000);
      await p.evaluate(() => {
        const e = window.__engine;
        if (!window.__w.trig) e.stoppage(() => e.setupScrum(Math.max(-30, Math.min(30, e.ball.x)), 0, 0));
      });
    }
    if (kind === 'lineout') {
      // lineouts are rare in a short AI match: after 20 s of play, the ball goes into touch
      await p.waitForTimeout(20000);
      await p.evaluate(() => {
        const e = window.__engine;
        if (!window.__w.trig) e.stoppage(() => e.setupLineout(Math.max(-30, Math.min(30, e.ball.x)), 1, 0));
      });
    }
    if (kind === 'kick' || kind === 'try') {
      // rare in a short AI match: after 20 s the carrier punts it / is through near the line
      await p.waitForTimeout(kind === 'try' ? 8000 : 20000);
      for (let k = 0; k < (kind === 'try' ? 30 : 1); k++) {
        if (await p.evaluate(() => window.__w.trig)) break;
        await p.waitForTimeout(1500);
      await p.evaluate((kind) => {
        const e = window.__engine;
        const c = e.ball.carrier;
        if (window.__w.trig || !c || e.phase !== 'play') return;
        const d = c.side === 0 ? 1 : -1;
        if (kind === 'kick') e.kickTo(c, 38, 0, 'punt');
        else {
          c.x = d * 41;
          c.z = Math.max(-20, Math.min(20, c.z));
          c.vx = d * 7.5;
          for (const o of e.players) if (o.side !== c.side && Math.abs(o.x - c.x) < 12) o.x -= d * 12;
        }
      }, kind);
      }
    }
    const found = await p.waitForFunction(() => window.__w.trig, null, { timeout: 240000, polling: 200 }).then(() => true).catch(() => false);
    if (!found) {
      console.log(kind, attempt, 'not found', await p.evaluate(() => window.__engine.phase));
      await ctx.close();
      return false;
    }
    await p.evaluate((D) => {
      const e = window.__engine;
      const st = document.createElement('style');
      st.textContent = 'body * { visibility: hidden !important } canvas { visibility: visible !important }';
      document.head.appendChild(st);
      // a close follow camera, side-on to the play, easing after the ball
      const b = e.ball;
      window.__cam = { x: b.x, z: b.z };
      e.updateCamera = () => {
        const k = window.__cam;
        k.x += (b.x - k.x) * 0.25;
        k.z += (b.z - k.z) * 0.25;
        e.camera.position.set(k.x - 2, Math.max(2.2, D * 0.32), k.z + D);
        e.camera.lookAt(k.x, 0.8, k.z);
        e.camera.fov = 42;
        e.camera.updateProjectionMatrix();
      };
    }, DIST[kind]);
    const log = [];
    for (let i = 0; i <= FRAMES[kind]; i++) {
      const info = await p.evaluate((i) => {
        const e = window.__engine;
        if (i > 0) for (let k = 0; k < 3; k++) e.frame(1 / 60);
        else e.frame(1 / 600);
        const c = e.ball.carrier;
        return { phase: e.phase, ball: e.ball.state, carrier: c ? `${c.side}:${c.num}` : '', fx: c?.av?.busy ?? '', score: [...e.score].join('-'), scored: window.__w.scored };
      }, i);
      log.push(info);
      await p.screenshot({ path: path.join(outDir, `${tag}-${kind}-${String(i * 50).padStart(4, '0')}.png`) });
    }
    fs.writeFileSync(path.join(outDir, `${tag}-${kind}.json`), JSON.stringify({ meta: { kind, attempt }, log }, null, 1));
    await ctx.close();
    if (kind === 'try' && !log.some((l) => l.scored)) return false;
    return true;
  }
})();
