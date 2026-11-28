import { useEffect, useRef, useState } from 'react';
import { KitPreviewScene } from '../../game/view/kitPreview';
import { getProfile } from '../../state/store';
import { nationById, CLUB_NATION } from '../../data/nations';
import { getUT } from '../../ut/store';
import { clubKit } from '../../ut/squad';
import { audio } from '../../util/audio';
import { haptic } from '../../util/haptics';
import { activityText, EMOTES, friendStats, onNotification, sendEmote, useOnline, type OnlineProfile } from '../api';
import { MiniBadge } from '../Hub';
import type { OnlineTab } from '../Hub';
import { bump } from '../achievements';
import { getRank, syncRank, tierOf, useRank } from '../rank';
import { RankEmblem } from './RankEmblem';

export type LobbyGo = (t: OnlineTab | 'season', opts?: { friend?: string; invite?: string }) => void;

const BIG: { id: OnlineTab; label: string; sub: string }[] = [
  { id: 'live', label: 'Live Match', sub: '1v1 in real time' },
  { id: 'challenges', label: 'Challenges', sub: 'Beat my score' },
  { id: 'league', label: 'Friends League', sub: 'Weekly table' },
  { id: 'boards', label: 'Leaderboards', sub: 'Friends only' },
  { id: 'events', label: 'Events', sub: 'Daily · weekend' },
  { id: 'trading', label: 'Trading', sub: 'Swap cards' },
];

/** Where friends stand round you: an arc of small platforms. */
const SPOTS = [
  { x: 14, y: 30, s: 0.82 },
  { x: 86, y: 30, s: 0.82 },
  { x: 6, y: 62, s: 0.9 },
  { x: 94, y: 62, s: 0.9 },
  { x: 28, y: 12, s: 0.7 },
  { x: 72, y: 12, s: 0.7 },
];

type Float = { id: number; who: string; e: string };

/** The Online lobby: you on a platform in the middle, online friends round you, the big buttons either side. */
export function Lobby({ open, onFriends }: { open: LobbyGo; onFriends: () => void }) {
  const o = useOnline();
  const me = o.me!;
  const rank = useRank();
  const host = useRef<HTMLDivElement>(null);
  const [rp, setRp] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<OnlineProfile | null>(null);
  const [floats, setFloats] = useState<Float[]>([]);
  const fid = useRef(0);
  const float = (who: string, e: string) => {
    const id = ++fid.current;
    setFloats((f) => [...f.slice(-5), { id, who, e }]);
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 2600);
  };

  // your player, in your Ultimate Team kit (or your favourite team's)
  useEffect(() => {
    const lowGfx = document.documentElement.dataset.gfx === 'low';
    if (lowGfx) return;
    const s = new KitPreviewScene(host.current!);
    const ut = getUT();
    const kit = ut.started ? clubKit(ut.club) : nationById(getProfile().lastQuick?.home ?? CLUB_NATION.id).kit;
    void s.showKit(kit, '#8b7bff');
    return () => s.dispose();
  }, []);
  useEffect(() => {
    syncRank();
    friendStats().then((rows) => setRp(Object.fromEntries(rows.map((r) => [r.user_id, r.rp ?? 0]))), () => {});
  }, []);
  // emotes from friends float up over their platform
  useEffect(
    () =>
      onNotification((n) => {
        if (n.kind === 'emote') float(String(n.body.from_id), String(n.body.emote));
      }),
    [],
  );

  const friends = [...o.friends].sort((a, b) => Number(o.online.has(b.id)) - Number(o.online.has(a.id))).slice(0, SPOTS.length);
  const tier = tierOf(rank.rp);
  const go = (t: OnlineTab | 'season', opts?: { friend?: string; invite?: string }) => {
    audio.blip();
    haptic('light');
    open(t, opts);
  };

  return (
    <div className="ow-lobby">
      <div className="ow-col">
        {BIG.slice(0, 3).map((b, i) => (
          <button key={b.id} className={`ow-big ${b.id === 'live' ? 'ow-hero' : ''}`} style={{ '--i': i } as React.CSSProperties} onClick={() => go(b.id)}>
            <b>{b.label}</b>
            <small>{b.sub}</small>
            {b.id === 'live' && <span className="ow-live-dot" />}
          </button>
        ))}
      </div>

      <div className="ow-stage">
        <div className="ow-grid-floor" aria-hidden />
        {/* friends on their platforms */}
        {friends.map((f, i) => {
          const on = o.online.has(f.id);
          const sp = SPOTS[i];
          return (
            <button
              key={f.id}
              className={`ow-friend ${on ? 'on' : ''}`}
              style={{ left: `${sp.x}%`, top: `${sp.y}%`, '--s': sp.s } as React.CSSProperties}
              onClick={() => (audio.blip(), setSel(f))}
            >
              <span className="ow-fav">
                <MiniBadge p={f} size={34} />
                <span className="ow-frank">
                  <RankEmblem tier={tierOf(rp[f.id] ?? 0).id} size={16} still />
                </span>
              </span>
              <span className="ow-plat" />
              <b>{f.username}</b>
              <small>
                <i className={`on-dot ${on ? 'on' : ''}`} /> {on ? activityText(o.activity[f.id]) : 'Offline'}
              </small>
              {floats
                .filter((x) => x.who === f.id)
                .map((x) => (
                  <em key={x.id} className="ow-float">
                    {x.e}
                  </em>
                ))}
            </button>
          );
        })}
        {friends.length === 0 && (
          <button className="ow-empty" onClick={onFriends}>
            Add friends with your code <b>{me.friend_code}</b>
          </button>
        )}
        {/* you */}
        <div className="ow-me">
          <div ref={host} className="ow-me-3d">
            {document.documentElement.dataset.gfx === 'low' && <MiniBadge p={me} size={86} />}
          </div>
          <span className="ow-plat big" />
          <div className="ow-me-tag">
            <RankEmblem tier={tier.id} size={22} />
            <b>{me.username}</b>
            <small>
              {tier.id} · {rank.rp} RP
            </small>
          </div>
          {floats
            .filter((x) => x.who === me.id)
            .map((x) => (
              <em key={x.id} className="ow-float me">
                {x.e}
              </em>
            ))}
        </div>
      </div>

      <div className="ow-col">
        {BIG.slice(3).map((b, i) => (
          <button key={b.id} className="ow-big" style={{ '--i': i + 3 } as React.CSSProperties} onClick={() => go(b.id)}>
            <b>{b.label}</b>
            <small>{b.sub}</small>
          </button>
        ))}
      </div>

      <div className="ow-dock">
        <button onClick={() => go('season')}>
          <RankEmblem tier={tier.id} size={18} still /> Season {getRank().season}
          {getRank().pending.length > 0 && <em className="ow-dot-badge" />}
        </button>
        <button onClick={() => go('squads')}>Friend Squads</button>
        <button onClick={() => go('profile')}>Profile</button>
        <button onClick={() => (audio.blip(), onFriends())}>
          Friends <span className="ow-count">{o.friends.filter((f) => o.online.has(f.id)).length}</span>
        </button>
      </div>

      {sel && (
        <div className="ow-sheet" onClick={() => setSel(null)}>
          <div className="ow-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="ow-sheet-head">
              <MiniBadge p={sel} size={44} />
              <div className="grow">
                <b>{sel.username}</b>
                <small>
                  {o.online.has(sel.id) ? activityText(o.activity[sel.id]) : 'Offline'} · {tierOf(rp[sel.id] ?? 0).id}
                </small>
              </div>
              <RankEmblem tier={tierOf(rp[sel.id] ?? 0).id} size={34} />
            </div>
            <div className="ow-actions">
              <button className="primary" onClick={() => (setSel(null), go('live', { invite: sel.id }))}>
                Invite to Live Match
              </button>
              <button onClick={() => (setSel(null), go('challenges', { friend: sel.id }))}>Challenge</button>
              <button onClick={() => (setSel(null), go('squads', { friend: sel.id }))}>Play their Squad</button>
              <button onClick={() => (setSel(null), go('trading', { friend: sel.id }))}>Trade</button>
              <button onClick={() => (setSel(null), go('profile', { friend: sel.id }))}>View Profile</button>
            </div>
            <div className="ow-emotes">
              {EMOTES.map((e) => (
                <button
                  key={e}
                  aria-label={`Send ${e}`}
                  onClick={async () => {
                    audio.blip(false);
                    float(me.id, e);
                    try {
                      await sendEmote(sel.id, e);
                      bump('emotes');
                    } catch {
                      /* rate limited */
                    }
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
