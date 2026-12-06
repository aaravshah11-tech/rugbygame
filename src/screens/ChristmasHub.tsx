import type { Go } from '../App';
import { TopBar } from '../ui/common';
import { audio } from '../util/audio';
import { applySettings, update, useProfile } from '../state/store';
import { buildMatch, nationTeam } from '../state/teams';
import { finishDrill } from '../state/outcomes';
import { adventDay, DOORS, isXmas, openDoor, useAdvent, xmasChallengeDone } from '../state/xmas';
import { markTried } from '../state/whatsNew';
import { playFun } from '../state/funModes';
import { ITEMS, owns } from '../state/locker';

/** Christmas event (1-31 December): advent calendar, Christmas challenges, the Christmas pack, snow matches. */
export function ChristmasHub({ go }: { go: Go }) {
  const p = useProfile();
  const opened = useAdvent();
  const today = adventDay();
  markTried('xmas');
  const drill = (d: 'snowball' | 'presents') => {
    audio.click();
    const cfg = { ...buildMatch(nationTeam(p.lastQuick?.home ?? 'ENG'), nationTeam('FRA'), true, p, d), snow: true, timeOfDay: 'night' as const };
    go({
      name: 'match',
      cfg,
      back: { name: 'xmas' },
      onDrillDone: (s, t) => {
        const out = finishDrill(d, s, t);
        const good = xmasChallengeDone(d, s, t);
        return { ...out, lines: [...out.lines, good ? (d === 'snowball' ? 'Unlocked: Avalanche tackle style!' : 'Unlocked: Christmas Jumper kit!') : `Score ${Math.ceil(t / 2)}+ to unlock the reward`] };
      },
    });
  };
  const festive = !!p.settings.festiveMusic;
  const xmasItems = ITEMS.filter((i) => i.src.startsWith('advent') || i.src === 'xmas');
  return (
    <div className="screen xmas-screen">
      <TopBar title="Christmas" accent="Event" onBack={() => go({ name: 'menu' })} />
      {!isXmas() && <p className="muted">The Christmas event runs 1–31 December. Anything you unlocked is yours to keep.</p>}
      <div className="xm-body">
        <div className="xm-left">
          <h2 className="section-title">Advent calendar</h2>
          <div className="xm-advent">
            {DOORS.map((d) => {
              const isOpen = opened.includes(d.day);
              const can = d.day <= today && !isOpen;
              return (
                <button key={d.day} className={`xm-door ${isOpen ? 'open' : ''} ${can ? 'ready' : ''}`} disabled={!can} onClick={() => (audio.coin(), void openDoor(d.day))}>
                  {isOpen ? (
                    <>
                      <span>{d.icon}</span>
                      <small>{d.label}</small>
                    </>
                  ) : (
                    <b>{d.day}</b>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <div className="xm-right">
          <h2 className="section-title">Christmas challenges</h2>
          <button className="xm-card" onClick={() => drill('snowball')} disabled={!isXmas()}>
            <b>⛄ Snowball Kick</b>
            <small>6 kicks · hit the moving snowmen behind the posts · reward: Avalanche tackle style</small>
          </button>
          <button className="xm-card" onClick={() => drill('presents')} disabled={!isXmas()}>
            <b>🎁 Present Run</b>
            <small>Grab the presents across the pitch in 60 seconds · reward: Christmas Jumper kit</small>
          </button>
          <button className="xm-card" onClick={() => (audio.click(), playFun(go, { home: p.lastQuick?.home ?? 'ENG', away: p.lastQuick?.away ?? 'NZL', mode: 'rumble', snow: true }, { name: 'xmas' }))}>
            <b>❄️ Snow Rumble</b>
            <small>Rugby Rumble on a snow pitch: white grass, orange lines, snow flying on every hit</small>
          </button>
          <button className="xm-card" onClick={() => (audio.click(), go({ name: 'ut', page: 'store' }))} disabled={!isXmas()}>
            <b>🎄 Christmas pack</b>
            <small>A guaranteed Christmas Legends card (Ultimate Team store)</small>
          </button>
          <button className={`xm-card ${festive ? 'on' : ''}`} onClick={() => {
              audio.click();
              update((x) => (x.settings.festiveMusic = !festive));
              applySettings();
              audio.stopMusic();
              audio.startMusic();
            }}>
            <b>🎵 Festive music {festive ? 'on' : 'off'}</b>
            <small>Jingle-bell menu music</small>
          </button>
          <div className="xm-unlocks">
            {xmasItems.map((i) => (
              <span key={i.id} className={owns(i.id) ? 'got' : ''}>
                {owns(i.id) ? '✓' : '🔒'} {i.name}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
