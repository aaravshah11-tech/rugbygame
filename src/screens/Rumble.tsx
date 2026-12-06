import { useState } from 'react';
import type { Go } from '../App';
import { CLUBS, NATIONS, SCHOOLS, nationById } from '../data/nations';
import { TeamLogo } from '../ui/logos';
import { TopBar } from '../ui/common';
import { audio } from '../util/audio';
import { getProfile } from '../state/store';
import { playFun, type FunOpts } from '../state/funModes';
import { isXmas } from '../state/xmas';
import { markTried } from '../state/whatsNew';
import { POWERS } from '../game/engine/fun';

const ALL = [...NATIONS, ...CLUBS, ...SCHOOLS];

/** Rugby Rumble: over-the-top arcade rugby. Pick two teams, toggle the madness, play. */
export function Rumble({ go }: { go: Go }) {
  const p = getProfile();
  const [home, setHome] = useState(p.lastQuick?.home ?? 'ENG');
  const [away, setAway] = useState(p.lastQuick?.away ?? 'NZL');
  const [chaos, setChaos] = useState(false);
  const [bigHead, setBigHead] = useState(false);
  const [snow, setSnow] = useState(isXmas());
  const [mode, setMode] = useState<'rumble' | 'blitz'>('rumble');
  markTried('rumble');
  const start = () => {
    audio.click();
    const o: FunOpts = { home, away, mode, chaos, bigHead, snow };
    playFun(go, o, { name: 'rumble' });
  };
  const pick = (side: 'home' | 'away', id: string) => (audio.click(), side === 'home' ? setHome(id) : setAway(id));
  const Team = ({ side, id }: { side: 'home' | 'away'; id: string }) => (
    <div className="rb-team">
      <TeamLogo id={id} size={64} />
      <select aria-label={side === 'home' ? 'Your team' : 'Opponent'} value={id} onChange={(e) => pick(side, e.target.value)}>
        {ALL.map((n) => (
          <option key={n.id} value={n.id}>
            {n.name}
          </option>
        ))}
      </select>
      <small>{side === 'home' ? 'You' : 'CPU'}</small>
    </div>
  );
  const Tog = ({ on, set, label, sub }: { on: boolean; set: (v: boolean) => void; label: string; sub: string }) => (
    <button className={`rb-tog ${on ? 'on' : ''}`} onClick={() => (audio.click(), set(!on))} aria-pressed={on}>
      <b>{label}</b>
      <small>{sub}</small>
    </button>
  );
  return (
    <div className="screen rumble-screen">
      <TopBar title="Rugby" accent="Rumble" onBack={() => go({ name: 'menu' })} />
      <div className="rb-body">
        <div className="rb-left">
          <div className="rb-logo">
            RUGBY <span>RUMBLE</span>
          </div>
          <p className="rb-blurb">Everyone 15% quicker · ball out of rucks in a second · no scrums or lineouts · MEGA HITs · ON FIRE after 2 tries in a row · power-ups on the pitch</p>
          <div className="rb-powers">
            {Object.values(POWERS).map((w) => (
              <span key={w.name} style={{ background: w.color }}>
                {w.icon} {w.name}
              </span>
            ))}
          </div>
          <div className="rb-fix">
            <Team side="home" id={home} />
            <span className="rb-vs">VS</span>
            <Team side="away" id={away} />
          </div>
        </div>
        <div className="rb-right">
          <div className="seg">
            <button className={mode === 'rumble' ? 'on' : ''} onClick={() => setMode('rumble')}>
              Rumble · 2×3 min
            </button>
            <button className={mode === 'blitz' ? 'on' : ''} onClick={() => setMode('blitz')}>
              Blitz · 90 s
            </button>
          </div>
          <Tog on={chaos} set={setChaos} label="🎰 Chaos" sub="A random modifier every match" />
          <Tog on={bigHead} set={setBigHead} label="🗿 Big Heads" sub="Exactly what it sounds like" />
          {isXmas() && <Tog on={snow} set={setSnow} label="❄️ Snow pitch" sub="Christmas event" />}
          <small className="muted">Tricks: double-tap PASS for a behind-the-back pass, SIDESTEP is a spin move.</small>
          <button className="btn primary rb-play" onClick={start}>
            {nationById(home).short} v {nationById(away).short} · PLAY
          </button>
        </div>
      </div>
    </div>
  );
}
