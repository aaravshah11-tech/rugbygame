import { useEffect, useRef, useState } from 'react';
import { KitPreviewScene } from '../game/view/kitPreview';
import { VENUES, venueFor } from '../data/venues';
import { nationSquad } from '../data/players';
import { TeamLogo } from '../ui/logos';
import type { Go } from '../App';
import { CLUBS, NATIONS, SCHOOLS, nationById } from '../data/nations';
import { Seg, TopBar } from '../ui/common';
import { update, useProfile } from '../state/store';
import { buildMatch, nationTeam } from '../state/teams';
import { nationOvr, simulateScore } from '../state/tournaments';
import { finishQuick } from '../state/outcomes';
import { finishFun, funConfig, type FunOpts } from '../state/funModes';
import { isXmas } from '../state/xmas';
import { markTried } from '../state/whatsNew';
import type { Difficulty, HalfLength, Weather } from '../state/types';
import { TacticsPanel } from '../ui/tactics';
import { audio } from '../util/audio';

export function QuickMatch({ go }: { go: Go }) {
  const p = useProfile();
  const [home, setHome] = useState(p.lastQuick?.home ?? 'ENG');
  const [away, setAway] = useState(p.lastQuick?.away ?? 'NZL');
  const [picking, setPicking] = useState<'home' | 'away'>('home');

  const pick = (id: string) => {
    audio.click();
    if (picking === 'home') {
      if (id === away) setAway(home);
      setHome(id);
      setPicking('away');
    } else {
      if (id === home) setHome(away);
      setAway(id);
      setPicking('home');
    }
  };

  // swipe on the showcase: next / previous team for the side being picked
  const order = [...NATIONS, ...CLUBS, ...SCHOOLS].map((n) => n.id);
  const swipeTeam = (dir: 1 | -1) => {
    const cur = picking === 'home' ? home : away;
    const other = picking === 'home' ? away : home;
    let i = order.indexOf(cur);
    do i = (i + dir + order.length) % order.length;
    while (order[i] === other);
    if (picking === 'home') setHome(order[i]);
    else setAway(order[i]);
  };

  const [tod, setTod] = useState<Tod>('auto');
  // any ground for any match ('' = the home team's own)
  const [ground, setGround] = useState('');
  const groundName = venueFor(ground || home).name;
  const [vs, setVs] = useState(false);
  const start = () => {
    audio.click();
    update((x) => (x.lastQuick = { home, away }));
    setVs(true);
  };
  const [blitz, setBlitz] = useState(false);
  const [chaos, setChaos] = useState(false);
  const [snow, setSnow] = useState(false);
  const kickOff = () => {
    // Update Day: Blitz, Chaos, snow pitch and your Locker kit all go through the fun-mode config
    const o: FunOpts = { home, away, mode: blitz ? 'blitz' : 'normal', chaos, snow, sevens, venue: ground };
    const cfg = funConfig(o);
    if (tod !== 'auto') cfg.timeOfDay = tod;
    if (blitz) markTried('blitz');
    if (chaos) markTried('chaos');
    go({ name: 'match', cfg, back: { name: 'quick' }, onFinish: (r) => finishFun(go, o, cfg, r, { name: 'quick' }) });
  };

  const [simMsg, setSimMsg] = useState('');
  const [sevens, setSevens] = useState(false);
  const simulate = () => {
    audio.click();
    const cfg = buildMatch(nationTeam(home), nationTeam(away), true, p);
    const sc = simulateScore(nationOvr(home), nationOvr(away));
    const out = finishQuick(cfg, {
      userScore: sc.homeScore, cpuScore: sc.awayScore, userTries: sc.homeTries, cpuTries: sc.awayTries,
      user: { tries: 0, tackles: 0, conversions: 0, passes: 0, penalties: 0, dropGoals: 0 },
    });
    setSimMsg(`${out.title} ${nationById(home).short} ${sc.homeScore} – ${sc.awayScore} ${nationById(away).short}${out.coins ? ` · +${out.coins} coins` : ''}`);
  };

  const H = nationById(home);
  const A = nationById(away);

  return (
    <div className="screen">
      {vs && <VsScreen home={home} away={away} venue={groundName} onDone={kickOff} />}
      <TopBar title="Quick" accent="Match" onBack={() => go({ name: 'menu' })} />
      <div className="row" style={{ flex: 1, minHeight: 0, alignItems: 'stretch' }}>
        <div className="scroll" style={{ flex: 1.4 }}>
          <p className="muted italic" style={{ margin: '0 0 8px' }}>
            Tap to choose {picking === 'home' ? <b style={{ color: 'var(--neon)' }}>YOUR TEAM</b> : <b style={{ color: 'var(--pink)' }}>OPPONENT</b>}
          </p>
          {[
            { label: 'Nations', list: NATIONS },
            { label: 'Clubs', list: CLUBS },
            { label: 'Schools', list: SCHOOLS },
          ].map((group) => (
            <div key={group.label} style={{ marginBottom: 10 }}>
              <div className="muted italic" style={{ fontSize: 12, margin: '2px 0 6px' }}>{group.label.toUpperCase()}</div>
              <div className="nation-grid">
                {group.list.map((n) => (
                  <button key={n.id} className={`nation-btn ${n.id === home ? 'sel' : n.id === away ? 'sel2' : ''}`} onClick={() => pick(n.id)}>
                    <TeamLogo id={n.id} />
                    <span>
                      <b>{n.name}</b>
                      <small>OVR {nationOvr(n.id)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <TeamShowcase id={picking === 'home' ? home : away} side={picking} onSwipe={(dir) => swipeTeam(dir)} />
        <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 260, minHeight: 0 }}>
          <div className="row qm-teams" style={{ justifyContent: 'space-around' }}>
            <button className="nation-btn sel" onClick={() => setPicking('home')}>
              <TeamLogo id={H.id} size={46} />
              <b>{H.short}</b>
            </button>
            <h2 style={{ color: 'var(--muted)' }}>VS</h2>
            <button className="nation-btn sel2" onClick={() => setPicking('away')}>
              <TeamLogo id={A.id} size={46} />
              <b>{A.short}</b>
            </button>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <select className="venue-select grow" aria-label="Stadium" value={ground} onChange={(e) => (audio.click(), setGround(e.target.value))}>
              <option value="">🏟 {venueFor(home).name} (home)</option>
              {Object.entries(VENUES).map(([id, v]) => (
                <option key={id} value={id}>
                  {v.name} · {v.city}
                </option>
              ))}
            </select>
            <button className="btn ghost" style={{ whiteSpace: 'nowrap' }} onClick={() => go({ name: 'stadiums', start: ground || home, back: { name: 'quick' } })}>
              View
            </button>
          </div>
          {/* options scroll on short screens; Kick off stays pinned below */}
          <div className="scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div className="muted italic" style={{ fontSize: 12, marginBottom: 4 }}>Format</div>
              <Seg<'15' | '7' | 'b'>
                value={blitz ? 'b' : sevens ? '7' : '15'}
                options={[{ v: '15', label: 'Fifteens' }, { v: '7', label: 'Sevens' }, { v: 'b', label: 'Blitz 90s' }]}
                onChange={(v) => (setSevens(v === '7'), setBlitz(v === 'b'))}
              />
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className={`btn ${chaos ? 'primary' : 'ghost'} grow`} onClick={() => (audio.click(), setChaos(!chaos))}>
                🎰 Chaos {chaos ? 'on' : 'off'}
              </button>
              {isXmas() && (
                <button className={`btn ${snow ? 'primary' : 'ghost'} grow`} onClick={() => (audio.click(), setSnow(!snow))}>
                  ❄️ Snow pitch
                </button>
              )}
            </div>
            <div>
              <div className="muted italic" style={{ fontSize: 12, marginBottom: 4 }}>Half length{sevens ? ' (sevens: up to 3 min)' : ''}</div>
              <Seg<HalfLength>
                value={p.settings.halfLength}
                options={[{ v: 3, label: '3 min' }, { v: 5, label: '5 min' }, { v: 8, label: '8 min' }]}
                onChange={(v) => update((x) => (x.settings.halfLength = v))}
              />
            </div>
            <div>
              <div className="muted italic" style={{ fontSize: 12, marginBottom: 4 }}>Difficulty</div>
              <Seg<Difficulty>
                value={p.settings.difficulty}
                options={[{ v: 'easy', label: 'Easy' }, { v: 'medium', label: 'Med' }, { v: 'hard', label: 'Hard' }, { v: 'elite', label: 'Elite' }]}
                onChange={(v) => update((x) => (x.settings.difficulty = v))}
              />
            </div>
            <MatchdayPreview venue={groundName} tod={tod} rain={p.settings.weather === 'rain'} />
            <div>
              <div className="muted italic" style={{ fontSize: 12, marginBottom: 4 }}>Kick-off time</div>
              <Seg<Tod>
                value={tod}
                options={[{ v: 'auto', label: 'Auto' }, { v: 'afternoon', label: 'Day' }, { v: 'golden', label: 'Sunset' }, { v: 'night', label: 'Night' }]}
                onChange={setTod}
              />
            </div>
            <div>
              <div className="muted italic" style={{ fontSize: 12, marginBottom: 4 }}>Weather</div>
              <Seg<Weather>
                value={p.settings.weather}
                options={[{ v: 'dry', label: 'Dry' }, { v: 'rain', label: 'Rain' }]}
                onChange={(v) => update((x) => (x.settings.weather = v))}
              />
            </div>
            <details className="tactics-drawer">
              <summary>Tactics</summary>
              <TacticsPanel value={p.settings.tactics} onChange={(t) => update((x) => (x.settings.tactics = t))} />
            </details>
            {simMsg && <div className="muted" style={{ fontSize: 13, textAlign: 'center' }}>{simMsg}</div>}
          </div>
          <div className="row" style={{ marginTop: 'auto', gap: 8 }}>
            <button className="btn ghost" style={{ minHeight: 54, whiteSpace: 'nowrap' }} onClick={simulate}>
              Simulate
            </button>
            <button className="btn primary grow" style={{ minHeight: 54, fontSize: 20, whiteSpace: 'nowrap' }} onClick={start}>
              Kick off
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const BARS: { label: string; of: (r: Record<string, number>) => number }[] = [
  { label: 'Attack', of: (r) => (r.passing + r.handling) / 2 },
  { label: 'Defence', of: (r) => r.tackling },
  { label: 'Power', of: (r) => r.strength },
  { label: 'Pace', of: (r) => r.pace },
  { label: 'Kicking', of: (r) => r.kicking },
];

/** The team being picked: 3D player in the kit, badge, rating bars. Swipe to change team. */
function TeamShowcase({ id, side, onSwipe }: { id: string; side: 'home' | 'away'; onSwipe: (dir: 1 | -1) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<KitPreviewScene | null>(null);
  const n = nationById(id);
  const accent = side === 'home' ? '#eb8f48' : '#ff3d6e';
  useEffect(() => {
    const s = new KitPreviewScene(host.current!);
    scene.current = s;
    return () => s.dispose();
  }, []);
  useEffect(() => {
    void scene.current?.showKit(n.kit, accent);
  }, [id, accent]); // eslint-disable-line react-hooks/exhaustive-deps
  const starters = nationSquad(id).starters;
  const avg = (f: (r: Record<string, number>) => number) => Math.round(starters.reduce((a, p) => a + f(p.ratings), 0) / starters.length);
  const down = useRef<number | null>(null);
  return (
    <div
      className={`showcase ${side}`}
      onPointerDown={(e) => (down.current = e.clientX)}
      onPointerUp={(e) => {
        if (down.current === null) return;
        const dx = e.clientX - down.current;
        down.current = null;
        if (Math.abs(dx) > 40) onSwipe(dx < 0 ? 1 : -1);
      }}
    >
      <div ref={host} className="showcase-3d" />
      <div className="showcase-head" key={id}>
        <TeamLogo id={id} size={44} />
        <div>
          <small>{side === 'home' ? 'Your team' : 'Opponent'}</small>
          <b>{n.name}</b>
        </div>
        <span className="showcase-ovr">{nationOvr(id)}</span>
      </div>
      <div className="showcase-bars" key={id + '-bars'}>
        {BARS.map((b, i) => {
          const v = avg(b.of);
          return (
            <div key={b.label} className="sbar">
              <span>{b.label}</span>
              <i>
                <em style={{ width: `${Math.max(4, ((v - 40) / 55) * 100)}%`, animationDelay: `${i * 0.06}s` }} />
              </i>
              <b>{v}</b>
            </div>
          );
        })}
      </div>
      <div className="showcase-swipe">
        <button aria-label="Previous team" onClick={() => onSwipe(-1)}>‹</button>
        <span>swipe</span>
        <button aria-label="Next team" onClick={() => onSwipe(1)}>›</button>
      </div>
    </div>
  );
}

type Tod = 'auto' | 'afternoon' | 'golden' | 'night';
const SKY: Record<Tod, [string, string]> = {
  auto: ['#2b3d63', '#121a2c'],
  afternoon: ['#7fb2e6', '#cfe3f2'],
  golden: ['#e48b4f', '#f6c48a'],
  night: ['#060913', '#16213d'],
};

/** A small live preview of the matchday: sky for the time, floodlights, rain. */
function MatchdayPreview({ venue, tod, rain }: { venue: string; tod: Tod; rain: boolean }) {
  const [a, b] = SKY[tod];
  const lit = tod === 'night' || tod === 'golden' || tod === 'auto';
  return (
    <div className={`md-prev ${rain ? 'rain' : ''} ${lit ? 'lit' : ''}`} style={{ '--s1': a, '--s2': b } as React.CSSProperties}>
      <svg viewBox="0 0 300 90" preserveAspectRatio="none" aria-hidden>
        <path d="M0 90 L0 52 Q75 30 150 28 Q225 30 300 52 L300 90 Z" fill="#0b1220" opacity="0.92" />
        <path d="M18 90 L24 58 Q90 42 150 41 Q210 42 276 58 L282 90 Z" fill="#111b2e" />
        <path d="M40 90 Q150 70 260 90 Z" fill="#2c6a35" />
        {[34, 98, 202, 266].map((x) => (
          <g key={x}>
            <line x1={x} x2={x} y1="10" y2="44" stroke="#2a3346" strokeWidth="2" />
            <rect x={x - 9} y="6" width="18" height="6" rx="1" className="md-lamp" />
          </g>
        ))}
      </svg>
      <span className="md-venue">{venue}</span>
    </div>
  );
}

/** Broadcast-style VS card before kick-off (tap to skip). */
function VsScreen({ home, away, venue, onDone }: { home: string; away: string; venue: string; onDone: () => void }) {
  const H = nationById(home);
  const A = nationById(away);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  useEffect(() => {
    audio.slam(0.25);
    const t = setTimeout(finish, 2200);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="vs-screen" onPointerDown={finish} role="button" aria-label="Kick off">
      <div className="vs-half h" style={{ '--c': H.kit.primary } as React.CSSProperties}>
        <TeamLogo id={home} size={110} />
        <b>{H.name}</b>
        <small>OVR {nationOvr(home)}</small>
      </div>
      <div className="vs-mid">
        <span>VS</span>
        <small>{venue}</small>
      </div>
      <div className="vs-half a" style={{ '--c': A.kit.primary } as React.CSSProperties}>
        <TeamLogo id={away} size={110} />
        <b>{A.name}</b>
        <small>OVR {nationOvr(away)}</small>
      </div>
    </div>
  );
}
