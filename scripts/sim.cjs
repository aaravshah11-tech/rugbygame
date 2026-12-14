/**
 * Difficulty measurement: plays whole matches headless (no rendering) with a bot on the user's team.
 * The bot uses the CPU's own decision making, answers mini-games with a "decent player" quality
 * (mean 0.68) and takes its place kicks with human-sized aim/power errors.
 *
 *   npx vite --port 5295 --host 127.0.0.1   (in another terminal)
 *   node scripts/sim.cjs [matchesPerLevel=20] [levels=easy,medium,hard,elite,legend] [out.json]
 */
const { chromium } = require('playwright');
const fs = require('fs');

const N = Number(process.argv[2] || 20);
const LEVELS = (process.argv[3] || 'easy,medium,hard,elite,legend').split(',');
const OUT = process.argv[4] || 'sim-results.json';
const BASE = process.env.SIM_URL || 'http://127.0.0.1:5295/';
const MODE = process.env.SIM_MODE || 'player';
const PAR = Number(process.env.SIM_PAR || 4);
// evenly matched pairs, both ways round
const PAIRS = [['IRE', 'FRA'], ['FRA', 'IRE'], ['NZL', 'RSA'], ['RSA', 'NZL'], ['ENG', 'SCO'], ['SCO', 'ENG'], ['AUS', 'ARG'], ['ARG', 'AUS']];

async function playMatch(page, diff, i) {
  const [u, o] = PAIRS[i % PAIRS.length];
  const seed = 1000 + i * 17;
  await page.goto(`${BASE}?device=iphone&devmatch=${u}&opp=${o}&diff=${diff}&half=5&seed=${seed}&gfx=low`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__engine?.players?.length, null, { timeout: 120000 });
  await page.evaluate(([seed, mode]) => {
    const e = window.__engine;
    cancelAnimationFrame(e.raf);
    e.raf = 0;
    e.render = () => {};
    e.simBot = true;
    e.simAi = mode === 'ai';
    let s = seed >>> 0;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
    // a decent player's timing: off the centre of the green by ~0.1 of the bar on average;
    // the green zone's width comes from the level (narrower = harder), like the real bar
    const JZ = { front: 1.3, middle: 1, back: 0.72 };
    let jz = 1;
    const botQ = () => {
      const zoneW = (e.dc ? e.dc.setPieceWindow : { easy: 0.3, medium: 0.185, hard: 0.15, elite: 0.08 }[e.cfg.difficulty] || 0.185) * jz;
      const off = Math.abs(gauss() * 0.11);
      return off <= zoneW / 2 ? 1 - (off / (zoneW / 2)) * 0.25 : Math.max(0, 0.7 - (off - zoneW / 2) * 2.2);
    };
    window.__bot = { rnd, gauss, botQ };
    window.__sim = { yellow: [0, 0], heldUp: 0, intercepts: 0, offloads: 0, phaseT: {}, phaseN: {}, lastPh: '' };
    const kt = e.kickTo.bind(e);
    window.__sim.kicks = {};
    e.kickTo = (p, d, a, type, ...rest) => { const K = window.__sim.kicks; const k = `${p.side}:${type}`; K[k] = (K[k] || 0) + 1; return kt(p, d, a, type, ...rest); };
    const pop = e.pop.bind(e);
    e.pop = (text, tone) => {
      const S = window.__sim;
      if (text === 'YELLOW CARD') S.yellow[tone === 'bad' ? 0 : 1]++;
      if (text === 'HELD UP!') S.heldUp++;
      if (text === 'INTERCEPT!' && tone === 'bad') S.intercepts++;
      if (text === 'OFFLOAD!' && tone === 'bad') S.offloads++;
      return pop(text, tone);
    };
    const emit = e.emit.bind(e);
    e.emit = (ev) => {
      if (ev.type === 'penalty') e.after(0.8, () => ev.resolve(ev.canKick && rnd() < 0.7 ? 'goal' : 'touch'));
      else if (ev.type === 'placekick') e.after(1, () => e.shootPlaceKick(gauss() * 1.6, 0.55 + gauss() * 0.06, gauss() * 0.3, 0));
      else if (ev.type === 'minigame' && ev.req.blocking) {
        jz = 1;
        if (ev.req.onPick) {
          // mostly the middle, sometimes front or back (people have favourites)
          const r = rnd();
          const j = r < 0.55 ? 'middle' : r < 0.8 ? 'front' : 'back';
          jz = JZ[j];
          ev.req.onPick(j);
        }
        e.after(0.6, () => ev.req.resolve(botQ()));
      }
      else if (ev.type === 'minigame') {
        const tap = () => {
          if (!e.maul || e.phase !== 'maul') return;
          if (rnd() < 0.68) ev.req.onTap();
          e.after(0.2, tap);
        };
        tap();
      } else if (ev.type === 'halftime') e.after(0.5, () => e.continueSecondHalf());
      else if (ev.type === 'intro' && ev.on) e.after(0.2, () => e.skipIntro && e.skipIntro());
      return emit(ev);
    };
    if (e.introHeld && e.startIntro) e.introHeld = false;
  }, [seed, MODE]);
  // the page may already sit in the intro; skip it
  if (process.env.SIM_CFG) {
    await page.evaluate(async (over) => {
      const { CFG } = await import('/src/game/gameConfig.ts');
      const merge = (a, b) => { for (const k of Object.keys(b)) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) merge((a[k] = a[k] || {}), b[k]); else a[k] = b[k]; } };
      merge(CFG, over);
    }, JSON.parse(process.env.SIM_CFG));
  }
  if (process.env.SIM_DC) await page.evaluate((over) => Object.assign(window.__engine.dc, over), JSON.parse(process.env.SIM_DC));
  await page.evaluate(() => window.__engine.skipIntro && window.__engine.skipIntro());
  const t0 = Date.now();
  for (let k = 0; k < 400; k++) {
    const done = await page.evaluate(() => {
      const e = window.__engine;
      const { rnd } = window.__bot;
      for (let f = 0; f < 3000; f++) {
        e.input.tackleHold = !e.simAi;
        // scrums: swipe to drive about three times a second, as people do
        if (e.scrum && e.scrum.stage === 'push' && rnd() < 3.2 / 30) e.input.actions.push({ type: 'scrumPush' });
        if (e.scrum && e.scrum.stage === 'choose' && e.scrum.chooseT > 0.8 && rnd() < 0.1) e.input.actions.push({ type: 'scrumPlay', play: rnd() < 0.5 ? 'left' : 'right' });
        e.frame(1 / 30);
        const PT = window.__sim.phaseT;
        PT[e.phase] = (PT[e.phase] || 0) + 1 / 30;
        {
          const W = window.__sim;
          const c = e.ball.carrier;
          const in22 = !!c && (e.phase === 'play' || e.phase === 'ruck') && (c.side === 0 ? c.x : -c.x) > 28;
          if (in22 && !W.was22) W.entries22 = (W.entries22 || 0) + 1;
          W.was22 = in22;
          if (in22) W.t22 = (W.t22 || 0) + 1 / 30;
        }
        if (e.phase !== window.__sim.lastPh) { const PN = window.__sim.phaseN; PN[e.phase] = (PN[e.phase] || 0) + 1; window.__sim.lastPh = e.phase; }
        if (e.phase === 'halftime') e.continueSecondHalf();
        if (e.ended || e.phase === 'fulltime') return true;
      }
      return false;
    });
    if (done) break;
    if (Date.now() - t0 > 240000) break;
  }
  return page.evaluate(([u, o]) => {
    const e = window.__engine;
    const m = e.ms;
    return { u, o, ended: e.ended, score: [...e.score], tries: [...e.tries], tackles: [...m.tackles], missed: [...m.missed], turnovers: [...m.turnovers], pens: [...m.pens], breaks: [...m.breaks], metres: [...m.metres], poss: [...m.poss], terr: [...m.terr], sim: window.__sim };
  }, [u, o]);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await ctx.addInitScript(() => {
    sessionStorage.setItem('tl-install-tip', '1');
    localStorage.setItem('tl-update-day', '1');
    localStorage.setItem('tryline.profile.v1', JSON.stringify({ version: 1, settings: { graphics: 'low' }, tutorial: { done: true, offered: true } }));
  });
  const all = {};
  for (const diff of LEVELS) {
    const res = [];
    let next = 0;
    const worker = async () => {
      const page = await ctx.newPage();
      page.on('pageerror', (err) => console.error('pageerror', err.message));
      while (next < N) {
        const i = next++;
        try {
          const r = await playMatch(page, diff, i);
          res.push(r);
          process.stdout.write(`${diff} #${i} ${r.u} ${r.score[0]}-${r.score[1]} ${r.o}${r.ended ? '' : ' (unfinished)'}\n`);
        } catch (err) {
          console.error(diff, i, err.message);
        }
      }
      await page.close();
    };
    await Promise.all(Array.from({ length: PAR }, worker));
    all[diff] = res;
    fs.writeFileSync(OUT, JSON.stringify(all, null, 1));
  }
  await browser.close();
  // summary
  const rows = [];
  for (const [diff, res] of Object.entries(all)) {
    const n = res.length || 1;
    const avg = (f) => (res.reduce((s, r) => s + f(r), 0) / n).toFixed(1);
    const wins = res.filter((r) => r.score[0] > r.score[1]).length;
    const draws = res.filter((r) => r.score[0] === r.score[1]).length;
    rows.push({ diff, n: res.length, win: `${Math.round((100 * (wins + draws / 2)) / n)}%`, margin: avg((r) => r.score[0] - r.score[1]), absMargin: avg((r) => Math.abs(r.score[0] - r.score[1])), userPts: avg((r) => r.score[0]), cpuPts: avg((r) => r.score[1]), triesU: avg((r) => r.tries[0]), triesC: avg((r) => r.tries[1]), missedU: avg((r) => r.missed[0]), missedC: avg((r) => r.missed[1]), tkl: avg((r) => r.tackles[0] + r.tackles[1]), pts: avg((r) => (r.score[0] + r.score[1]) / 2), tries: avg((r) => (r.tries[0] + r.tries[1]) / 2), turnU: avg((r) => r.turnovers[0]), turnC: avg((r) => r.turnovers[1]), pensU: avg((r) => r.pens[0]), pensC: avg((r) => r.pens[1]), yelU: avg((r) => r.sim ? r.sim.yellow[0] : 0), int: avg((r) => r.sim ? r.sim.intercepts : 0), offl: avg((r) => r.sim ? r.sim.offloads : 0) });
  }
  console.table(rows);
  // where the match time goes (seconds of game time per match)
  for (const [diff, res] of Object.entries(all)) {
    const T = {};
    for (const r of res) for (const [k, v] of Object.entries(r.sim?.phaseT || {})) T[k] = (T[k] || 0) + v / res.length;
    const N2 = {};
    for (const r of res) for (const [k, v] of Object.entries(r.sim?.phaseN || {})) N2[k] = (N2[k] || 0) + v / res.length;
    console.log(diff, 'phase counts:', Object.entries(N2).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
    const a2 = (f) => (res.reduce((s, r) => s + (f(r) || 0), 0) / (res.length || 1)).toFixed(1);
    console.log(diff, '22 entries/match:', a2((r) => r.sim?.entries22), ' secs in 22:', a2((r) => r.sim?.t22), ' breaks:', a2((r) => r.breaks[0] + r.breaks[1]));
    const KK = {};
    for (const r of res) for (const [k, v] of Object.entries(r.sim?.kicks || {})) KK[k] = (KK[k] || 0) + v / res.length;
    console.log(diff, 'kicks:', JSON.stringify(Object.fromEntries(Object.entries(KK).map(([k, v]) => [k, +v.toFixed(1)]))), ' metres:', a2((r) => r.metres[0]), a2((r) => r.metres[1]));
    console.log(diff, 'phase seconds:', Object.entries(T).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  }
})();
