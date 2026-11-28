import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { HudState, InputState } from '../../game/types';
import { haptic } from '../../util/haptics';
import type { LiveMatch } from './session';
import './live.css';
import { EMOTES } from '../api';
import { tierOf } from '../rank';
import { RankEmblem } from '../world/RankEmblem';

/** Ping, connection problems, and the guest's own mini-games (goal-kick timing, push). */
export function LiveHud({ live, hud, input, onExit }: { live: LiveMatch; hud: HudState; input: InputState; onExit: () => void }) {
  const v = useSyncExternalStore(
    (f) => live.subscribe(f),
    () => live.view,
  );
  const ping = v.rtt ? `${v.rtt} ms` : '…';
  const s = live.setup;
  const myRp = (live.role === 'host' ? s.hostRp : s.guestRp) ?? 0;
  const oppRp = (live.role === 'host' ? s.guestRp : s.hostRp) ?? 0;
  const meName = live.role === 'host' ? s.hostName : s.guestName;
  const bad = v.rtt > 220;
  return (
    <>
      <div className={`live-chip ${bad ? 'bad' : ''}`} title={v.transport === 'p2p' ? 'Direct connection' : 'Relay connection'}>
        <b>LIVE</b>
        <RankEmblem tier={tierOf(myRp).id} size={14} still />
        <span>{meName}</span>
        <span className="vs">v</span>
        <RankEmblem tier={tierOf(oppRp).id} size={14} still />
        <span>{v.opp}</span>
        <i className={`live-dot ${v.transport}`} /> {ping}
      </div>
      <div className="live-emotes">
        {EMOTES.map((e) => (
          <button key={e} aria-label={`Send ${e}`} onPointerDown={(ev) => (ev.stopPropagation(), live.sendEmote(e))}>
            {e}
          </button>
        ))}
      </div>
      {v.emote && performance.now() - v.emote.at < 2500 && (
        <span key={v.emote.at} className={`live-float ${v.emote.mine ? 'mine' : ''}`}>
          {v.emote.e}
        </span>
      )}
      {v.role === 'guest' && v.kick && <KickTiming chance={v.kick.chance} onTap={(q) => live.kickTap(q)} />}
      {v.role === 'guest' && (hud.phase === 'maul' || (hud.phase === 'scrum' && !hud.scrum)) && (
        <button
          className="live-push"
          onPointerDown={(e) => {
            e.stopPropagation();
            input.actions.push({ type: 'scrumPush' });
            haptic('light');
          }}
        >
          PUSH!
          <small>tap fast</small>
        </button>
      )}
      {v.role === 'guest' && v.paused && v.status === 'ok' && <div className="live-banner">Paused by {v.opp}</div>}
      {v.status === 'lost' && (
        <div className="sheet">
          <div className="card" style={{ textAlign: 'center' }}>
            <h2>Connection lost</h2>
            <p className="muted">Waiting for {v.opp} to reconnect… {Math.max(0, 30 - v.lostFor)}s</p>
            <button className="btn" onClick={onExit}>
              Leave match
            </button>
          </div>
        </div>
      )}
      {v.status === 'left' && (
        <div className="sheet">
          <div className="card" style={{ textAlign: 'center' }}>
            <h2>{v.opp} left the match</h2>
            <p className="muted">The match has ended. It doesn't count towards your stats.</p>
            <button className="btn primary" onClick={onExit}>
              Back to Online
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Goal kick for the guest: stop the marker in the green. Bigger green for an easier kick. */
function KickTiming({ chance, onTap }: { chance: number; onTap: (q: number) => void }) {
  const [x, setX] = useState(0);
  const t0 = useRef(performance.now());
  const done = useRef(false);
  const green = 0.08 + chance * 0.14;
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const t = (performance.now() - t0.current) / 1000;
      setX((Math.sin(t * 3.4 - Math.PI / 2) + 1) / 2);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const tap = () => {
    if (done.current) return;
    done.current = true;
    const off = Math.abs(x - 0.5);
    onTap(off <= green ? 1 - (off / green) * 0.3 : Math.max(0, 0.6 - (off - green) * 2));
    haptic('tackle');
  };
  return (
    <div className="live-kick" onPointerDown={(e) => (e.stopPropagation(), tap())}>
      <b>Goal kick: tap when the marker is in the green</b>
      <div className="live-kick-bar">
        <i className="g" style={{ left: `${(0.5 - green) * 100}%`, width: `${green * 200}%` }} />
        <i className="m" style={{ left: `${x * 100}%` }} />
      </div>
      <small>Tap anywhere</small>
    </div>
  );
}
