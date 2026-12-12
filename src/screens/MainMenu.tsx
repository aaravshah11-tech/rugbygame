import { GameLogo } from '../ui/GameLogo';
import './hub.css';
import { BRAND } from '../brand';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Go, Route } from '../App';
import { MenuScene } from '../game/menuScene';
import { CLUB_NATION, nationById } from '../data/nations';
import { venueFor } from '../data/venues';
import { claimChallenge, claimLoginReward, getProfile, LOGIN_EXTRAS, LOGIN_REWARDS, reduceMotion, update, useProfile } from '../state/store';
import type { Profile } from '../state/types';
import { TeamLogo } from '../ui/logos';
import { BrandLogo } from '../ui/BrandLogo';
import { GROUND_TITLE, COMP_TITLE } from '../data/sponsors';
import { pickMatchSponsors } from '../sponsors/manager';
import { getUT } from '../ut/store';
import { SaveSheet } from '../ui/SaveSheet';
import { AdminPanel } from '../ui/AdminPanel';
import { IconCrown, IconGear, IconGift, IconPlaybook, IconSave, IconGlobe, IconPosts, IconShield, IconTarget, IconTrophy, IconWhistle } from '../ui/icons';
import { audio } from '../util/audio';
import { isStandalone } from '../util/device';
import { SpinWheel, WhatsNew } from '../ui/UpdateDay';
import { isNew, splashDue, type NewKey } from '../state/whatsNew';
import { spinReady, xpBonus } from '../state/missions';
import { checkUnlocks } from '../state/locker';
import { getAchievements } from '../online/achievements';
import { passLevel } from '../online/rank';
import { settleLastMonth, monthName } from '../online/ladder';
import { activityText, getOnline, useOnline } from '../online/api';
import { ClubBadge } from '../ut/ui';
import { playFun } from '../state/funModes';
import { IconCards, IconFlame, IconRunner, IconShirt, IconStadium } from '../ui/icons';

let dailyShown = false;
const today = () => new Date().toISOString().slice(0, 10);
/** the launch intro plays once per app launch */
let introPlayed = false;

// ---------------------------------------------------------------- derived display data
/** A level for show, earned from what's already in the save: matches, wins, tries, trophies, drills. */
function levelOf(p: Profile) {
  const trophies = p.trophies.championship + p.trophies.worldCup + p.trophies.seasons + (p.trophies.league ?? 0) + (p.trophies.prem ?? 0);
  let xp = xpBonus() + p.stats.matches * 120 + p.stats.wins * 180 + p.stats.tries * 30 + p.stats.tackles * 2 + trophies * 600 + Object.keys(p.trainingDone).length * 150;
  let level = 1;
  let need = 800;
  while (xp >= need) {
    xp -= need;
    level++;
    need = 800 + (level - 1) * 200;
  }
  return { level, frac: xp / need };
}

function compHint(p: Profile, kind: 'six' | 'league' | 'prem'): string {
  const c = p.comps[kind];
  if (!c) return 'Pick a team to start';
  if (c.stage === 'done') return c.champion === c.user ? 'Champions!' : 'Season complete';
  if (c.stage === 'league') return `Round ${Math.min(c.round, c.rounds)} of ${c.rounds}`;
  return c.stage === 'final' ? 'The final' : 'Semi-finals';
}

function wcHint(p: Profile): string {
  const w = p.worldCup;
  if (!w) return 'Pick a nation';
  if (w.stage === 'done') return w.champion === w.user ? 'World champions!' : 'Tournament over';
  if (w.eliminated) return 'Knocked out';
  return { group: 'Pool stage', QF: 'Quarter-finals', SF: 'Semi-finals', Final: 'The final' }[w.stage];
}

interface ModeTile {
  key: string;
  title: string;
  sub: string;
  hint: string;
  accent: string;
  icon: (p: { className?: string }) => React.ReactElement;
  route: Route;
  /** run instead of navigating (e.g. Blitz starts straight away) */
  run?: () => void;
  isNew?: NewKey;
}

function useCountUp(target: number, animate: boolean) {
  const [v, setV] = useState(animate ? 0 : target);
  const from = useRef(animate ? 0 : target);
  useEffect(() => {
    if (!animate) {
      setV(target);
      from.current = target;
      return;
    }
    const start = performance.now();
    const a = from.current;
    const dur = 900;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      const e = 1 - (1 - k) ** 3;
      setV(Math.round(a + (target - a) * e));
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, animate]);
  return v;
}

// ---------------------------------------------------------------- launch intro
function LaunchIntro({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    // floodlight banks clunk on one by one, then the logo slams in
    [0.12, 0.38, 0.64].forEach((d) => audio.clunk(d));
    audio.slam(0.95);
    // dev: ?introhold keeps it up for screenshots
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('introhold')) return;
    const t = setTimeout(onDone, 1900);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="launch" onPointerDown={onDone} role="button" aria-label="Skip intro">
      <div className="launch-lights">
        <i style={{ animationDelay: '0.12s' }} />
        <i style={{ animationDelay: '0.38s' }} />
        <i style={{ animationDelay: '0.64s' }} />
      </div>
      <div className="launch-logo2">
        <GameLogo size={64} animated edition />
      </div>
      <div className="launch-flash" />
      <small className="launch-skip">Tap to skip</small>
    </div>
  );
}

// ---------------------------------------------------------------- menu
export function MainMenu({ go }: { go: Go }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<MenuScene | null>(null);
  const p = useProfile();
  const motion = !reduceMotion();
  const [intro, setIntro] = useState(!introPlayed && motion);
  const [daily, setDaily] = useState(false);
  // first launch: offer the tutorial once the intro has finished (never forced)
  const [tutOffer, setTutOffer] = useState(() => !p.tutorial?.done && !p.tutorial?.offered && p.stats.matches === 0);
  const [saveOpen, setSaveOpen] = useState(false);
  const [whatsNew, setWhatsNew] = useState(splashDue);
  const [spin, setSpin] = useState(spinReady);
  // Update Day: unlock cosmetics you've earned; settle last month's ladder
  useEffect(() => {
    checkUnlocks(levelOf(getProfile()).level, Object.keys(getAchievements().unlocked).length, passLevel());
    if (getOnline().status === 'ready') void settleLastMonth().then((r) => r && r.rank <= 3 && setTimeout(() => alert(`${monthName(r.month)} ladder: you finished ${r.rank} of ${r.of}!`), 400));
  }, []);
  const [admin, setAdmin] = useState(false);
  const [more, setMore] = useState(false);
  const [soon, setSoon] = useState('');
  useEffect(() => {
    if (!soon) return;
    const t = setTimeout(() => setSoon(''), 2600);
    return () => clearTimeout(t);
  }, [soon]);
  const on = useOnline();
  const ut = getUT();
  const utPacks = ut.packs.length;
  const meName = on.me?.username ?? (ut.started ? ut.club.name : 'Player');
  const lastBallTap = useRef(0);
  const [installTip, setInstallTip] = useState(!isStandalone() && !sessionStorage.getItem('tl-install-tip'));
  const fav = nationById(p.lastQuick?.home ?? CLUB_NATION.id);
  const favKit = (p.lastQuick ? fav : CLUB_NATION).kit;

  useEffect(() => {
    const s = new MenuScene(host.current!, favKit, { reduceMotion: !motion, intro: !introPlayed && motion, sponsors: p.settings.realSponsors !== false ? pickMatchSponsors('quick', p.lastQuick?.home ?? 'ENG', p.lastQuick?.away ?? 'NZL') : null });
    scene.current = s;
    if (import.meta.env.DEV) Object.assign(window, { __menu: s });
    audio.startMusic();
    return () => {
      scene.current = null;
      s.dispose();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const endIntro = useMemo(
    () => () => {
      introPlayed = true;
      setIntro(false);
      scene.current?.lightsOn();
    },
    [],
  );
  useEffect(() => {
    if (!motion) introPlayed = true;
  }, [motion]);

  useEffect(() => {
    if (!installTip) return;
    const t = setTimeout(() => {
      sessionStorage.setItem('tl-install-tip', '1');
      setInstallTip(false);
    }, 6000);
    return () => clearTimeout(t);
  }, [installTip]);

  // Daily Rewards opens by itself at most once per day (after the intro); after that it's behind the DAILY button.
  useEffect(() => {
    if (intro || tutOffer || p.daily.pendingReward <= 0 || dailyShown) return;
    dailyShown = true;
    const d = new Date().toISOString().slice(0, 10);
    let last = '';
    try {
      last = localStorage.getItem('tl-daily-auto') ?? '';
      localStorage.setItem('tl-daily-auto', d);
    } catch {
      /* private mode */
    }
    if (last !== d) setDaily(true);
  }, [p.daily.pendingReward, intro, tutOffer]);

  const nav = (r: Route) => {
    audio.click();
    go(r);
  };
  const unclaimed = p.daily.challenges.filter((c) => !c.claimed && c.progress >= c.target).length + (p.daily.pendingReward > 0 ? 1 : 0);
  const lv = levelOf(p);
  const sponsored = p.settings.realSponsors !== false;
  const coins = useCountUp(p.coins, motion);

  // hero fixture: the teams last played in Quick Match (or the classic)
  const home = p.lastQuick?.home ?? 'ENG';
  const away = p.lastQuick?.away ?? 'NZL';
  const H = nationById(home);
  const A = nationById(away);

  const scenDone = p.scenarios && p.scenarios.date === today() ? p.scenarios.done.length : 0;
  const kickPassed = Object.values(p.kickLevels ?? {}).filter((k) => k.passed).length;
  const drills = Object.keys(p.trainingDone).length;
  const tiles: ModeTile[] = [
    { key: 'blitz', title: 'Blitz · 90s', sub: '7-a-side · tries only', hint: 'One tap: straight into a match', accent: '#ffd23f', icon: IconWhistle, route: { name: 'quick' }, isNew: 'blitz', run: () => (audio.click(), playFun(go, { home, away, mode: 'blitz' }, { name: 'menu' })) },
    { key: 'locker', title: 'The Locker', sub: 'Cosmetics', hint: 'Kits, boots, caps, celebrations', accent: '#c07bff', icon: IconShirt, route: { name: 'locker' }, isNew: 'locker' },
    { key: 'plays', title: 'Set Plays', sub: 'Playbook · design', hint: `${(p.settings.customPlays ?? []).length} of your own · ${(p.settings.favPlays ?? []).length} starred`, accent: '#eb8f48', icon: IconPlaybook, route: { name: 'setplays' } },
    { key: 'league', title: 'Nations League', sub: 'North v South', hint: compHint(p, 'league'), accent: 'var(--pink)', icon: IconGlobe, route: { name: 'comp', kind: 'league' } },
    { key: 'six', title: 'Six Nations', sub: 'Championship', hint: compHint(p, 'six'), accent: 'var(--cyan)', icon: IconCrown, route: { name: 'comp', kind: 'six' } },
    { key: 'prem', title: 'The Prem', sub: '10 clubs', hint: compHint(p, 'prem'), accent: 'var(--gold)', icon: IconShield, route: { name: 'comp', kind: 'prem' } },
    { key: 'wc', title: 'World Cup', sub: 'Pools · knockouts', hint: wcHint(p), accent: '#5aa0ff', icon: IconTrophy, route: { name: 'worldcup' } },
    { key: 'ch', title: 'Challenges', sub: 'Daily scenarios', hint: scenDone >= 3 ? 'All done today' : `${3 - scenDone} challenge${3 - scenDone === 1 ? '' : 's'} left`, accent: '#ff8a3d', icon: IconTarget, route: { name: 'challenges' } },
    { key: 'kick', title: 'Kicking', sub: 'Easy → extreme', hint: `${kickPassed} of 5 levels passed`, accent: 'var(--neon)', icon: IconPosts, route: { name: 'kicking' } },
    { key: 'train', title: 'Training', sub: 'Tutorials', hint: drills >= 4 ? 'All drills cleared' : `${drills} of 4 drills cleared`, accent: '#7de3ff', icon: IconWhistle, route: { name: 'training' } },
    { key: 'stadiums', title: 'Stadiums', sub: 'Explore', hint: 'Every ground in 3D', accent: '#b9c6ff', icon: IconStadium, route: { name: 'stadiums', back: { name: 'menu' } } },
  ];

  const small = [
    { key: 'six', title: 'Six Nations', icon: IconCrown, route: { name: 'comp', kind: 'six' } as Route, run: undefined as undefined | (() => void), isNew: undefined as NewKey | undefined },
    { key: 'plays', title: 'Set Plays', icon: IconPlaybook, route: { name: 'setplays' } as Route, run: undefined, isNew: undefined },
    { key: 'rumble', title: 'Rumble', icon: IconFlame, route: { name: 'rumble' } as Route, run: undefined, isNew: 'rumble' as NewKey },
  ];
  const onSub =
    on.status === 'disabled' ? 'Not set up' : on.status === 'offline' ? 'Offline' : on.status === 'connecting' ? 'Connecting…' : on.status === 'noprofile' ? 'Make your name' : `${on.online.size} friend${on.online.size === 1 ? '' : 's'} online`;
  const friendNews = on.status !== 'ready' ? ['Go online to see what your friends are up to'] : on.friends.length === 0 ? ['Add friends with your friend code'] : on.friends.slice(0, 3).map((f) => `${f.username} · ${on.online.has(f.id) ? activityText(on.activity[f.id]) : `level ${f.level}`}`);

  // the player on the right: drag for parallax, tap for a celebration
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  return (
    <div className={`screen menu ${intro ? 'pre' : 'in'}`} style={{ padding: 0 }}>
      <div ref={host} className="menu-bg" />
      <div className="menu-shade" />
      <div
        className="menu-player-hit"
        aria-label="Player"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
          scene.current?.requestTilt();
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.hypot(dx, dy) > 8) d.moved = true;
          scene.current?.dragParallax(dx / innerWidth, dy / innerHeight);
        }}
        onPointerUp={(e) => {
          // double tap the ball: the passcode box for the admin panel
          const b = scene.current?.ballScreen();
          const onBall = !!b && Math.hypot(e.clientX - b.x, e.clientY - b.y) < 60;
          if (drag.current && !drag.current.moved && onBall) {
            const now = performance.now();
            if (now - lastBallTap.current < 450) {
              lastBallTap.current = 0;
              drag.current = null;
              setAdmin(true);
              return;
            }
            lastBallTap.current = now;
          }
          if (drag.current && !drag.current.moved) scene.current?.celebrate();
          drag.current = null;
          scene.current?.dragParallax(0, 0, true);
        }}
        onPointerCancel={() => {
          drag.current = null;
          scene.current?.dragParallax(0, 0, true);
        }}
      />

      <div className="menu-layer2 hub">
        {/* profile banner */}
        <header className="hub-top">
          <GameLogo size={22} className="hub-logo" />
          <button className="hub-prof" onClick={() => nav({ name: 'locker' })} aria-label="Your profile">
            {ut.started ? <ClubBadge c={ut.club.badge} size={34} /> : <span className="hub-ava">{(meName[0] ?? 'P').toUpperCase()}</span>}
            <span className="hub-prof-txt">
              <b>{meName}</b>
              <span className="hub-lv">
                <em>LV {lv.level}</em>
                <span className="xp">
                  <i style={{ width: `${Math.round(lv.frac * 100)}%` }} />
                </span>
              </span>
            </span>
          </button>
          <div className="grow" />
          <button className="hub-chip" onClick={() => (audio.click(), setDaily(true))} aria-label="Daily rewards">
            <IconGift className="ic" />
            {unclaimed > 0 && <em className="badge">{unclaimed}</em>}
          </button>
          <button className="hub-chip" onClick={() => (audio.click(), setSaveOpen(true))} aria-label="Save game">
            <IconSave className="ic" />
          </button>
          <span className="hub-coins">
            <span className="coin-dot" />
            {coins.toLocaleString()}
          </span>
          <button className="hub-chip" aria-label="Settings" onClick={() => nav({ name: 'settings' })}>
            <IconGear className="ic" />
          </button>
        </header>

        <div className="hub-body">
          <div className="hub-main">
            <div className="hub-big">
              <button className="hb hb-play" onClick={() => nav({ name: 'quick' })} style={{ '--i': 0 } as React.CSSProperties}>
                <span className="hb-kick">Quick match</span>
                <span className="hb-title">Play</span>
                <span className="hb-fix">
                  <span className="hb-tl"><TeamLogo id={home} size={22} /></span>
                  <b>{H.short}</b>
                  <i>v</i>
                  <b>{A.short}</b>
                  <span className="hb-tl"><TeamLogo id={away} size={22} /></span>
                </span>
                <span className="hb-sub">{venueFor(home).name}</span>
                {sponsored && (
                  <span className="hb-spon">
                    <BrandLogo id={GROUND_TITLE[home] ?? COMP_TITLE.quick} height={11} />
                  </span>
                )}
                <span className="hb-go" aria-hidden>
                  ▶
                </span>
              </button>
              <button className="hb hb-career" onClick={() => (audio.click(), setSoon('Career mode arrives later in Season 2'))} style={{ '--i': 1 } as React.CSSProperties}>
                <em className="hb-new">NEW</em>
                <IconRunner className="hb-ic" />
                <span className="hb-kick">Be a pro</span>
                <span className="hb-title">Career</span>
                <span className="hb-sub">Academy → Lions</span>
              </button>
              <button className="hb hb-ut" onClick={() => nav({ name: 'ut' })} style={{ '--i': 2 } as React.CSSProperties}>
                {utPacks > 0 && <em className="hb-new">{utPacks} PACK{utPacks > 1 ? 'S' : ''}</em>}
                <IconCards className="hb-ic" />
                <span className="hb-kick">Packs · SBCs</span>
                <span className="hb-title">
                  Ultimate
                  <br />
                  Team
                </span>
                <span className="hb-sub">{ut.started ? `${ut.cards.length} cards` : 'Starter pack'}</span>
              </button>
              <button className="hb hb-online" onClick={() => nav({ name: 'online' })} style={{ '--i': 3 } as React.CSSProperties}>
                <IconGlobe className="hb-ic" />
                <span className="hb-kick">Friends · leagues</span>
                <span className="hb-title">Online</span>
                <span className="hb-sub">
                  <i className={`on-dot ${on.status === 'ready' && on.online.size > 0 ? 'on' : ''}`} /> {onSub}
                </span>
              </button>
            </div>
            <div className="hub-small">
              {small.map((t, i) => (
                <button key={t.key} className="hs" onClick={() => (t.run ? t.run() : nav(t.route))} style={{ '--i': i + 4 } as React.CSSProperties}>
                  {t.isNew && isNew(t.isNew) && <em className="hb-new sm">NEW</em>}
                  <t.icon className="hs-ic" />
                  <span>{t.title}</span>
                </button>
              ))}
              <button className="hs" onClick={() => (audio.click(), setMore(true))} style={{ '--i': 8 } as React.CSSProperties}>
                <span className="hs-dots" aria-hidden>
                  •••
                </span>
                <span>More</span>
              </button>
            </div>
          </div>

          <aside className="hub-news" aria-label="News">
            <h4>News</h4>
            <button className="hn hn-hero" onClick={() => (audio.click(), setWhatsNew(true))}>
              <small>{BRAND.edition}</small>
              <b>{BRAND.edition} is here</b>
              <span>New name, new look, new modes. See what's changed.</span>
            </button>
            <div className="hn">
              <small>This week</small>
              {p.daily.challenges.slice(0, 2).map((c) => (
                <div key={c.id} className="hn-ch">
                  <span>{c.label}</span>
                  <span className="xp">
                    <i style={{ width: `${Math.min(100, (c.progress / c.target) * 100)}%` }} />
                  </span>
                </div>
              ))}
            </div>
            <div className="hn">
              <small>Friends</small>
              {friendNews.map((t, i) => (
                <span key={i} className="hn-line">
                  {t}
                </span>
              ))}
            </div>
          </aside>
        </div>
      </div>

      {more && (
        <div className="sheet" onClick={() => setMore(false)}>
          <div className="card hub-more" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <h2 className="grow">All modes</h2>
              <button className="btn back" onClick={() => setMore(false)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="hub-more-grid">
              {tiles.map((t) => (
                <button key={t.key} className="hm" style={{ '--accent': t.accent } as React.CSSProperties} onClick={() => (setMore(false), t.run ? t.run() : nav(t.route))}>
                  <t.icon className="hm-ic" />
                  <b>{t.title}</b>
                  <small>{t.hint}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {soon && (
        <div className="toast" onClick={() => setSoon('')}>
          {soon}
        </div>
      )}

      {intro && <LaunchIntro onDone={endIntro} />}
      {!intro && !tutOffer && whatsNew && <WhatsNew onClose={() => setWhatsNew(false)} />}
      {!intro && !whatsNew && spin && <SpinWheel onClose={() => setSpin(false)} />}

      {saveOpen && <SaveSheet onClose={() => setSaveOpen(false)} />}
      {admin && <AdminPanel onClose={() => setAdmin(false)} />}

      {tutOffer && !intro && (
        <div className="sheet">
          <div className="card tut-offer" style={{ textAlign: 'center', maxWidth: 460 }}>
            <small className="muted" style={{ letterSpacing: '0.18em', fontWeight: 800 }}>WELCOME TO {BRAND.name}</small>
            <h2>New here? Play the tutorial</h2>
            <p className="muted">Ten quick steps on the real pitch: running, passing, your first try, kicking, defence, rucks and set pieces, then a mini match. Finish it for 2,500 coins and a free Gold pack.</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button
                className="btn primary"
                onClick={() => {
                  update((q) => (q.tutorial = { done: false, rewarded: !!q.tutorial?.rewarded, offered: true }));
                  setTutOffer(false);
                  nav({ name: 'tutorial' });
                }}
              >
                Play tutorial
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  audio.click();
                  update((q) => (q.tutorial = { done: false, rewarded: !!q.tutorial?.rewarded, offered: true }));
                  setTutOffer(false);
                }}
              >
                Not now
              </button>
            </div>
            <p className="muted" style={{ fontSize: 11, marginTop: 8 }}>You can play it any time from Settings or Training.</p>
          </div>
        </div>
      )}

      {installTip && !daily && !intro && (
        <div className="toast" onClick={() => (sessionStorage.setItem('tl-install-tip', '1'), setInstallTip(false))}>
          Tip: Share → Add to Home Screen to play full screen ✕
        </div>
      )}

      {daily && (
        <div className="sheet" onClick={() => setDaily(false)}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <h2 className="grow">Daily Rewards</h2>
              <button className="btn back" onClick={() => setDaily(false)}>
                ✕
              </button>
            </div>
            <p className="muted" style={{ margin: '4px 0 8px' }}>
              Login streak: day {p.daily.streak} of 7 · miss a day and your weekly streak saver keeps it going{p.daily.saverUsed ? ' (used this week ✓)' : ''}
            </p>
            <div className="row" style={{ gap: 6 }}>
              {LOGIN_REWARDS.map((r, i) => (
                <div
                  key={i}
                  className={`day-chip ${i + 1 === p.daily.streak ? 'now' : ''}`}
                  style={{ opacity: i + 1 < p.daily.streak || (i + 1 === p.daily.streak && p.daily.pendingReward === 0) ? 0.45 : 1 }}
                >
                  <small>DAY {i + 1}</small>
                  <b>{r}</b>
                  {LOGIN_EXTRAS[i] && <small>+ {LOGIN_EXTRAS[i]}</small>}
                </div>
              ))}
            </div>
            {p.daily.pendingReward > 0 && (
              <button className="btn primary" style={{ width: '100%', marginTop: 10 }} onClick={claimLoginReward}>
                Claim {p.daily.pendingReward} coins
              </button>
            )}
            <h3 style={{ marginTop: 16 }}>Today's challenges</h3>
            {p.daily.challenges.map((c) => (
              <div key={c.id} className="row" style={{ marginTop: 8 }}>
                <div className="grow">
                  <b className="italic">{c.label}</b>
                  <div className="stam" style={{ width: '100%', marginTop: 4 }}>
                    <i style={{ width: `${(c.progress / c.target) * 100}%` }} />
                  </div>
                </div>
                <span className="muted" style={{ fontSize: 12 }}>
                  {c.progress}/{c.target}
                </span>
                <button className="btn primary" style={{ minWidth: 96 }} disabled={c.claimed || c.progress < c.target} onClick={() => claimChallenge(c.id)}>
                  {c.claimed ? 'Done' : `+${c.reward}`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
