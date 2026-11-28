import { useEffect, useMemo, useRef, useState } from 'react';
import type { Go, Route } from '../App';
import { MenuScene } from '../game/menuScene';
import { CLUB_NATION, nationById } from '../data/nations';
import { venueFor } from '../data/venues';
import { claimChallenge, claimLoginReward, LOGIN_REWARDS, reduceMotion, update, useProfile } from '../state/store';
import type { Profile } from '../state/types';
import { TeamLogo } from '../ui/logos';
import { BrandLogo } from '../ui/BrandLogo';
import { GROUND_TITLE, COMP_TITLE } from '../data/sponsors';
import { pickMatchSponsors } from '../sponsors/manager';
import { getUT } from '../ut/store';
import { SaveSheet } from '../ui/SaveSheet';
import { AdminPanel } from '../ui/AdminPanel';
import { IconBell, IconCrown, IconGear, IconGift, IconPlaybook, IconSave, IconGlobe, IconPosts, IconShield, IconShirt, IconStadium, IconTarget, IconTrophy, IconUser, IconWhistle } from '../ui/icons';
import { haptic } from '../util/haptics';
import { connect, friendsOnline, notificationText, unread, useOnline } from '../online/api';
import { MiniBadge } from '../online/Hub';
import { activeEvents } from '../online/events';
import { buildMatch, nationTeam } from '../state/teams';
import { finishQuick } from '../state/outcomes';
import { view } from '../ut/pool';
import { squadViews, teamRating } from '../ut/squad';
import { UTCard } from '../ut/Card';
import { PLAYBOOK } from './SetPlays';
import { MASTER_AT, playUses } from '../state/mastery';
import './menu2.css';
import { audio } from '../util/audio';
import { isStandalone } from '../util/device';

let dailyShown = false;
/** title sponsor on each mode tile */
const TILE_SPONSOR: Record<string, string> = { league: COMP_TITLE.league, six: COMP_TITLE.six, prem: COMP_TITLE.prem, wc: COMP_TITLE.wc, squad: COMP_TITLE.club, ch: COMP_TITLE.challenge, kick: COMP_TITLE.kick, train: COMP_TITLE.training };
const today = () => new Date().toISOString().slice(0, 10);
/** the launch intro plays once per app launch */
let introPlayed = false;

// ---------------------------------------------------------------- derived display data
/** A level for show, earned from what's already in the save: matches, wins, tries, trophies, drills. */
function levelOf(p: Profile) {
  const trophies = p.trophies.championship + p.trophies.worldCup + p.trophies.seasons + (p.trophies.league ?? 0) + (p.trophies.prem ?? 0);
  let xp = p.stats.matches * 120 + p.stats.wins * 180 + p.stats.tries * 30 + p.stats.tackles * 2 + trophies * 600 + Object.keys(p.trainingDone).length * 150;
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
      <div className="launch-logo">
        TRY <span>LINE</span>
      </div>
      <div className="launch-flash" />
      <small className="launch-skip">Tap to skip</small>
    </div>
  );
}

// ---------------------------------------------------------------- menu
type HeroId = 'quick' | 'ut' | 'online';
const HEROES: HeroId[] = ['quick', 'ut', 'online'];
let lastFocus: HeroId = 'quick';

/** Every other mode, in the MORE sheet (two taps from the menu). */
interface MoreItem {
  key: string;
  title: string;
  hint: string;
  accent: string;
  icon: (p: { className?: string }) => React.ReactElement;
  run: () => void;
}

export function MainMenu({ go }: { go: Go }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<MenuScene | null>(null);
  const p = useProfile();
  const o = useOnline();
  const motion = !reduceMotion();
  const [intro, setIntro] = useState(!introPlayed && motion);
  const [daily, setDaily] = useState(false);
  // first launch: offer the tutorial once the intro has finished (never forced)
  const [tutOffer, setTutOffer] = useState(() => !p.tutorial?.done && !p.tutorial?.offered && p.stats.matches === 0);
  const [saveOpen, setSaveOpen] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [more, setMore] = useState(false);
  const [profile, setProfile] = useState(false);
  const [focus, setFocusRaw] = useState<HeroId>(lastFocus);
  const setFocus = (h: HeroId) => {
    lastFocus = h;
    setFocusRaw(h);
  };
  const lastBallTap = useRef(0);
  const [installTip, setInstallTip] = useState(!isStandalone() && !sessionStorage.getItem('tl-install-tip'));
  const fav = nationById(p.lastQuick?.home ?? CLUB_NATION.id);
  const favKit = (p.lastQuick ? fav : CLUB_NATION).kit;

  useEffect(() => {
    const s = new MenuScene(host.current!, favKit, { reduceMotion: !motion, intro: !introPlayed && motion, sponsors: p.settings.realSponsors !== false ? pickMatchSponsors('quick', p.lastQuick?.home ?? 'ENG', p.lastQuick?.away ?? 'NZL') : null });
    scene.current = s;
    if (import.meta.env.DEV) Object.assign(window, { __menu: s });
    audio.startMusic();
    void connect();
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

  // Daily Rewards opens by itself at most once per day (after the intro); after that it's behind the gift button.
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
    haptic('light');
    go(r);
  };
  const unclaimed = p.daily.challenges.filter((c) => !c.claimed && c.progress >= c.target).length + (p.daily.pendingReward > 0 ? 1 : 0);
  const lv = levelOf(p);
  const sponsored = p.settings.realSponsors !== false;
  const coins = useCountUp(p.coins, motion);
  const bell = o.status === 'ready' ? unread() : 0;

  // QUICK PLAY: the next match is the one you played last (or the classic)
  const home = p.lastQuick?.home ?? 'ENG';
  const away = p.lastQuick?.away ?? 'NZL';
  const H = nationById(home);
  const A = nationById(away);
  const playNow = () => {
    audio.click();
    haptic('light');
    update((x) => (x.lastQuick = { home, away }));
    const cfg = buildMatch(nationTeam(home), nationTeam(away), true, p);
    go({ name: 'match', cfg, back: { name: 'menu' }, onFinish: (r) => finishQuick(cfg, r) });
  };

  // ULTIMATE TEAM: your best three cards, squad rating, packs waiting
  const ut = getUT();
  const best = useMemo(() => (ut.started ? [...ut.cards].map(view).sort((a, b) => b.ovr - a.ovr).slice(0, 3) : []), [ut.started, ut.cards.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const squadOvr = useMemo(() => {
    if (!ut.started) return 0;
    const v = squadViews(ut);
    return teamRating(v.xv, v.bench);
  }, [ut.started, ut.xv.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const packs = ut.packs.length;

  // ONLINE
  const fo = o.status === 'ready' ? friendsOnline() : 0;
  const onlineSub = o.status === 'disabled' ? 'Not set up' : o.status === 'offline' ? 'Offline' : o.status === 'connecting' ? 'Connecting…' : o.status === 'noprofile' ? 'Make your online name' : `${fo} friend${fo === 1 ? '' : 's'} online`;

  // SECONDARY
  const uses = playUses();
  const allPlays = [...PLAYBOOK.map((x) => x.id), ...(p.settings.customPlays ?? []).map((c) => 'custom:' + c.id)];
  const mastered = allPlays.filter((id) => (uses[id] ?? 0) >= MASTER_AT).length;

  const scenDone = p.scenarios && p.scenarios.date === today() ? p.scenarios.done.length : 0;
  const kickPassed = Object.values(p.kickLevels ?? {}).filter((k) => k.passed).length;
  const drills = Object.keys(p.trainingDone).length;
  const close = (f: () => void) => () => {
    setMore(false);
    f();
  };
  const moreItems: MoreItem[] = [
    { key: 'league', title: 'Nations League', hint: compHint(p, 'league'), accent: 'var(--pink)', icon: IconGlobe, run: () => nav({ name: 'comp', kind: 'league' }) },
    { key: 'prem', title: 'The Prem', hint: compHint(p, 'prem'), accent: 'var(--gold)', icon: IconShield, run: () => nav({ name: 'comp', kind: 'prem' }) },
    { key: 'wc', title: 'World Cup', hint: wcHint(p), accent: '#5aa0ff', icon: IconTrophy, run: () => nav({ name: 'worldcup' }) },
    { key: 'champ', title: 'Championship Season', hint: 'Classic season mode', accent: 'var(--cyan)', icon: IconCrown, run: () => nav({ name: 'championship' }) },
    { key: 'ch', title: 'Challenges', hint: scenDone >= 3 ? 'All done today' : `${3 - scenDone} left today`, accent: '#ff8a3d', icon: IconTarget, run: () => nav({ name: 'challenges' }) },
    { key: 'kick', title: 'Kicking', hint: `${kickPassed} of 5 levels passed`, accent: 'var(--neon)', icon: IconPosts, run: () => nav({ name: 'kicking' }) },
    { key: 'train', title: 'Training', hint: drills >= 4 ? 'All drills cleared' : `${drills} of 4 drills`, accent: '#7de3ff', icon: IconWhistle, run: () => nav({ name: 'training' }) },
    { key: 'tut', title: 'Tutorial', hint: p.tutorial?.done ? 'Play it again' : '10 quick steps', accent: '#7de3ff', icon: IconWhistle, run: () => nav({ name: 'tutorial' }) },
    { key: 'stad', title: 'Stadiums', hint: 'Explore every ground', accent: '#b9c6ff', icon: IconStadium, run: () => nav({ name: 'stadiums', back: { name: 'menu' } }) },
    { key: 'viewer', title: 'Squad Viewer', hint: 'Players in 3D', accent: '#b9c6ff', icon: IconShirt, run: () => nav({ name: 'viewer' }) },
    { key: 'profile', title: 'Profile', hint: `Level ${lv.level} · ${p.stats.matches} matches`, accent: 'var(--neon)', icon: IconUser, run: () => (audio.click(), setProfile(true)) },
    { key: 'daily', title: 'Daily Rewards', hint: unclaimed ? `${unclaimed} to claim` : `Day ${Math.max(1, p.daily.streak)} of 7`, accent: 'var(--gold)', icon: IconGift, run: () => (audio.click(), setDaily(true)) },
    { key: 'save', title: 'Save Game', hint: 'Back up or move phones', accent: '#7de3ff', icon: IconSave, run: () => (audio.click(), setSaveOpen(true)) },
    { key: 'controls', title: 'Controls', hint: 'Move the buttons', accent: '#b9c6ff', icon: IconGear, run: () => nav({ name: 'controls' }) },
    { key: 'settings', title: 'Settings', hint: 'Sound, graphics, game', accent: '#b9c6ff', icon: IconGear, run: () => nav({ name: 'settings' }) },
  ];

  // ticker: your results, friend activity, the current promo
  const ticker = useMemo(() => {
    const items: { t: string; k: 'me' | 'friend' | 'promo' }[] = [];
    (p.recent ?? []).forEach((r, i) => {
      items.push({ k: 'me', t: `${i === 0 ? 'Last match' : 'Result'}: ${nationById(r.home).short} ${r.homeScore}–${r.awayScore} ${nationById(r.away).short} · ${r.tries} ${r.tries === 1 ? 'try' : 'tries'}` });
    });
    const s = p.stats;
    if (s.matches) items.push({ k: 'me', t: `Record W${s.wins} D${s.draws} L${s.losses} · ${s.tries} tries` });
    else items.push({ k: 'me', t: 'Welcome to Try Line · play a match to start your record' });
    o.notifications.slice(0, 4).forEach((n) => items.push({ k: 'friend', t: notificationText(n) }));
    for (const e of activeEvents().slice(0, 3)) items.push({ k: 'promo', t: `${e.kind === 'daily' ? 'Daily' : e.kind === 'tournament' ? 'Weekend' : 'Promo'}: ${e.name}` });
    items.push({ k: 'me', t: `Daily streak: day ${Math.max(1, p.daily.streak)} of 7` });
    return items;
  }, [p.recent, p.stats, p.daily.streak, o.notifications]);

  // carousel: swipe or tap to focus; tap the focused card to open it
  const swipe = useRef<{ x: number; moved: boolean } | null>(null);
  const fi = HEROES.indexOf(focus);
  const openHero = (h: HeroId) => {
    if (h === 'quick') nav({ name: 'quick' });
    else if (h === 'ut') nav({ name: 'ut' });
    else {
      audio.whoosh(0.35);
      haptic('tackle');
      go({ name: 'online' });
    }
  };
  const tapHero = (h: HeroId) => {
    if (swipe.current?.moved) return;
    if (h !== focus && innerWidth < 1000) {
      audio.click();
      haptic('light');
      setFocus(h);
    } else openHero(h);
  };

  // the player in the stadium behind: drag for parallax, tap for a celebration
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const ballTap = (x: number, y: number) => {
    const b = scene.current?.ballScreen();
    return !!b && Math.hypot(x - b.x, y - b.y) < 60;
  };

  return (
    <div className={`screen menu mm ${intro ? 'pre' : 'in'}`} style={{ padding: 0 }}>
      <div ref={host} className="menu-bg" />
      <div className="menu-shade mm-shade" />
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
          if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.moved = true;
          scene.current?.dragParallax((e.clientX - d.x) / innerWidth, (e.clientY - d.y) / innerHeight);
        }}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved && ballTap(e.clientX, e.clientY)) {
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

      <div className="mm-layer">
        {/* ------------------------------------------------ top bar */}
        <header className="mm-top" style={{ '--i': 0 } as React.CSSProperties}>
          <div className="mm-logo" aria-label="Try Line">
            <span className="t">TRY</span>
            <span className="l">LINE</span>
            <i className="mm-sweep" />
          </div>
          {/* the rugby ball: looks like decoration; double tap for the dev panel passcode */}
          <button
            className="mball"
            aria-label="Rugby ball"
            onClick={() => {
              const now = performance.now();
              if (now - lastBallTap.current < 450) {
                lastBallTap.current = 0;
                setAdmin(true);
              } else lastBallTap.current = now;
            }}
          >
            <svg viewBox="0 0 40 26" width="26" height="18" aria-hidden>
              <ellipse cx="20" cy="13" rx="18" ry="11" fill="#f4efe3" stroke="#c9c0ac" strokeWidth="1.5" transform="rotate(-18 20 13)" />
              <path d="M9 17 Q20 9 31 9" stroke="#b3122e" strokeWidth="2" fill="none" transform="rotate(-18 20 13)" />
              <path d="M16 11.5 l2 3 M20 10.6 l2 3 M24 10 l2 3" stroke="#555" strokeWidth="1.3" transform="rotate(-18 20 13)" />
            </svg>
          </button>
          <div className="mm-level" title={`Level ${lv.level}`}>
            <b>LV {lv.level}</b>
            <span className="mm-xp">
              <i style={{ width: `${Math.round(lv.frac * 100)}%` }} />
            </span>
          </div>
          <div className="grow" />
          <span className="mm-coins" aria-label={`${p.coins} coins`}>
            <span className="coin-dot" />
            {coins.toLocaleString()}
          </span>
          <button className="mm-ic" aria-label="Daily rewards" onClick={() => (audio.click(), haptic('light'), setDaily(true))}>
            <IconGift className="ic" />
            {unclaimed > 0 && <em className="badge">{unclaimed}</em>}
          </button>
          <button className="mm-ic" aria-label="Notifications" onClick={() => nav({ name: 'online' })}>
            <IconBell className="ic" />
            {bell > 0 && <em className="badge">{bell}</em>}
          </button>
          <button className="mm-avatar" aria-label="Profile" onClick={() => (audio.click(), haptic('light'), setProfile(true))} style={{ '--k1': fav.kit.primary, '--k2': fav.kit.secondary } as React.CSSProperties}>
            {o.me ? <MiniBadge p={o.me} size={30} /> : <TeamLogo id={fav.id} size={26} />}
          </button>
        </header>

        {/* ------------------------------------------------ heroes */}
        <div
          className="mm-heroes"
          data-focus={focus}
          onPointerDown={(e) => (swipe.current = { x: e.clientX, moved: false })}
          onPointerMove={(e) => {
            const s = swipe.current;
            if (!s || s.moved) return;
            const dx = e.clientX - s.x;
            if (Math.abs(dx) > 36) {
              s.moved = true;
              const ni = Math.max(0, Math.min(2, fi + (dx < 0 ? 1 : -1)));
              if (ni !== fi) {
                audio.click();
                haptic('light');
                setFocus(HEROES[ni]);
              }
            }
          }}
          onPointerUp={() => setTimeout(() => (swipe.current = null), 0)}
        >
          {/* QUICK PLAY */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Quick Play"
            className={`mm-hero hq ${focus === 'quick' ? 'focus' : fi > 0 ? 'back-l' : ''}`}
            style={{ '--i': 1, '--h': H.kit.primary, '--a': A.kit.primary } as React.CSSProperties}
            onClick={() => tapHero('quick')}
          >
            <span className="mm-hero-bg" />
            <span className="mm-hero-tag">Quick Play</span>
            <div className="hq-faceoff" aria-hidden>
              <span className="hq-side h">
                <TeamLogo id={home} size={innerHeight > 600 ? 118 : 54} />
              </span>
              <span className="hq-vs">VS</span>
              <span className="hq-side a">
                <TeamLogo id={away} size={innerHeight > 600 ? 118 : 54} />
              </span>
            </div>
            <div className="mm-hero-foot">
              <div className="mm-hero-title">Quick Play</div>
              <div className="mm-hero-sub">
                Next: <b>{H.short}</b> v <b>{A.short}</b> · {venueFor(home).name}
              </div>
              {sponsored && (
                <div className="mm-hero-spons">
                  <small>in association with</small> <BrandLogo id={GROUND_TITLE[home] ?? COMP_TITLE.quick} height={12} />
                </div>
              )}
            </div>
            <button
              className="mm-play"
              onClick={(e) => {
                e.stopPropagation();
                playNow();
              }}
            >
              PLAY <span>▶</span>
            </button>
          </div>

          {/* ULTIMATE TEAM */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Ultimate Team"
            className={`mm-hero hu ${focus === 'ut' ? 'focus' : fi > 1 ? 'back-l' : 'back-r'}`}
            style={{ '--i': 2 } as React.CSSProperties}
            onClick={() => tapHero('ut')}
          >
            <span className="mm-hero-bg" />
            <span className="hu-rays" />
            {packs > 0 && <span className="mm-badge gold">{packs} PACK{packs > 1 ? 'S' : ''} AVAILABLE</span>}
            <span className="mm-hero-tag">Ultimate Team</span>
            <div className="hu-fan" aria-hidden>
              {best.length === 3 ? (
                best.map((v, i) => (
                  <span key={v.card.uid} className={`hu-card c${i}`}>
                    <UTCard card={v.card} size={66} hideStats />
                  </span>
                ))
              ) : (
                <>
                  <i className="hu-back c0" />
                  <i className="hu-back c1" />
                  <i className="hu-back c2" />
                </>
              )}
            </div>
            <div className="mm-hero-foot">
              <div className="mm-hero-title gold">Ultimate Team</div>
              <div className="mm-hero-sub">{ut.started ? <>{ut.club.name} · <b>{squadOvr}</b> squad rating</> : '10,000 coins + starter pack'}</div>
            </div>
          </div>

          {/* ONLINE: a portal into another game */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Online"
            className={`mm-hero ho ${focus === 'online' ? 'focus' : 'back-r'} ${o.status === 'offline' || o.status === 'disabled' ? 'off' : ''}`}
            style={{ '--i': 3 } as React.CSSProperties}
            onClick={() => tapHero('online')}
          >
            <span className="ho-grid" />
            <span className="ho-scan" />
            <span className="ho-live">
              <i /> LIVE
            </span>
            {unread(['challenge', 'trade', 'league', 'squad_match', 'live']) > 0 && <span className="mm-badge red">{unread(['challenge', 'trade', 'league', 'squad_match', 'live'])}</span>}
            <span className="mm-hero-tag ho-tag">Try Line Online</span>
            <div className="ho-holo" aria-hidden>
              <span className="ho-ring" />
              <span className="ho-glitch" data-t="ONLINE">
                ONLINE
              </span>
            </div>
            <div className="mm-hero-foot">
              <div className="ho-friends">
                {Array.from({ length: Math.min(5, Math.max(1, fo)) }).map((_, i) => (
                  <i key={i} className={i < fo ? 'on' : ''} />
                ))}
                <span>{onlineSub}</span>
              </div>
              <div className="mm-hero-sub ho-sub">Live 1v1 · ranks · leagues · trades</div>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------ secondary + more */}
        <div className="mm-second" style={{ '--i': 4 } as React.CSSProperties}>
          <button className="mm-tile" style={{ '--accent': '#c6ff1a' } as React.CSSProperties} onClick={() => nav({ name: 'setplays' })}>
            <IconPlaybook className="mm-tile-ic" />
            <span className="mm-tile-txt">
              <b>Set Plays</b>
              <small>Playbook · practise · design</small>
            </span>
            <span className="mm-prog">
              <em>
                {mastered}/{allPlays.length}
              </em>
              <small>mastered</small>
            </span>
          </button>
          <button className="mm-tile" style={{ '--accent': '#2ee6e0' } as React.CSSProperties} onClick={() => nav({ name: 'comp', kind: 'six' })}>
            <IconCrown className="mm-tile-ic" />
            <span className="mm-tile-txt">
              <b>Six Nations</b>
              <small>{sponsored && <BrandLogo id={TILE_SPONSOR.six} height={10} />} Championship</small>
            </span>
            <span className="mm-prog">
              <em className="sm">{compHint(p, 'six')}</em>
            </span>
          </button>
          <button className="mm-more" data-more onClick={() => (audio.click(), haptic('light'), setMore(true))}>
            <span className="dots">
              <i />
              <i />
              <i />
              <i />
            </span>
            More
          </button>
        </div>

        <div className="mm-ticker" aria-label="News" style={{ '--i': 5 } as React.CSSProperties}>
          <span className="ticker-tag">Live</span>
          <div className="ticker-track">
            <div className="ticker-run">
              {[...ticker, ...ticker].map((t, i) => (
                <span key={i} className={`tk-${t.k}`}>
                  {t.t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {more && (
        <div className="mm-sheet" onClick={() => setMore(false)}>
          <div className="mm-sheet-card" onClick={(e) => e.stopPropagation()}>
            <span className="mm-grab" />
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 className="mm-h">More modes</h2>
              <button className="btn back" aria-label="Close" onClick={() => setMore(false)}>
                ✕
              </button>
            </div>
            <div className="mm-grid">
              {moreItems.map((m, i) => (
                <button key={m.key} className="mm-gtile" style={{ '--accent': m.accent, '--i': i } as React.CSSProperties} onClick={close(m.run)}>
                  <m.icon className="mm-gtile-ic" />
                  <b>{m.title}</b>
                  <small>{m.hint}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {profile && (
        <div className="mm-sheet" onClick={() => setProfile(false)}>
          <div className="mm-sheet-card narrow" onClick={(e) => e.stopPropagation()}>
            <span className="mm-grab" />
            <div className="mm-prof">
              <span className="mm-prof-av" style={{ '--k1': fav.kit.primary } as React.CSSProperties}>
                {o.me ? <MiniBadge p={o.me} size={64} /> : <TeamLogo id={fav.id} size={56} />}
              </span>
              <div className="grow">
                <h2 className="mm-h" style={{ margin: 0 }}>{o.me?.username ?? 'Player'}</h2>
                <div className="mm-level big">
                  <b>LEVEL {lv.level}</b>
                  <span className="mm-xp">
                    <i style={{ width: `${Math.round(lv.frac * 100)}%` }} />
                  </span>
                </div>
              </div>
              <button className="btn back" aria-label="Close" onClick={() => setProfile(false)}>
                ✕
              </button>
            </div>
            <div className="mm-stats">
              {[
                ['Matches', p.stats.matches],
                ['Won', p.stats.wins],
                ['Tries', p.stats.tries],
                ['Tackles', p.stats.tackles],
                ['Trophies', p.trophies.championship + p.trophies.worldCup + p.trophies.seasons + (p.trophies.league ?? 0) + (p.trophies.prem ?? 0)],
              ].map(([k, v]) => (
                <div key={k}>
                  <b>{v}</b>
                  <small>{k}</small>
                </div>
              ))}
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn primary" onClick={() => (setProfile(false), nav({ name: 'online', tab: 'profile' }))}>
                Online profile
              </button>
              <button className="btn" onClick={() => (setProfile(false), setSaveOpen(true))}>
                Save game
              </button>
              <button className="btn ghost" onClick={() => (setProfile(false), nav({ name: 'settings' }))}>
                Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {intro && <LaunchIntro onDone={endIntro} />}

      {saveOpen && <SaveSheet onClose={() => setSaveOpen(false)} />}
      {admin && <AdminPanel onClose={() => setAdmin(false)} />}

      {tutOffer && !intro && (
        <div className="sheet">
          <div className="card tut-offer" style={{ textAlign: 'center', maxWidth: 460 }}>
            <small className="muted" style={{ letterSpacing: '0.18em', fontWeight: 800 }}>WELCOME TO TRY LINE</small>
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
            <p className="muted" style={{ margin: '4px 0 8px' }}>Login streak: day {p.daily.streak} of 7</p>
            <div className="row" style={{ gap: 6 }}>
              {LOGIN_REWARDS.map((r, i) => (
                <div
                  key={i}
                  className={`day-chip ${i + 1 === p.daily.streak ? 'now' : ''}`}
                  style={{ opacity: i + 1 < p.daily.streak || (i + 1 === p.daily.streak && p.daily.pendingReward === 0) ? 0.45 : 1 }}
                >
                  <small>DAY {i + 1}</small>
                  <b>{r}</b>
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
