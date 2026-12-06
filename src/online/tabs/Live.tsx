import { useEffect, useRef, useState } from 'react';
import type { Go } from '../../App';
import { NATIONS } from '../../data/nations';
import { getProfile } from '../../state/store';
import { audio } from '../../util/audio';
import { errText, sb } from '../client';
import { nameOf, useOnline } from '../api';
import { MiniBadge } from '../Hub';
import { reportMatch } from '../hooks';
import { LiveLink } from '../live/link';
import { liveConfig, LiveMatch, type LiveSetup } from '../live/session';
import { addRp, getRank, h2h, noteH2h, tierOf } from '../rank';
import { RankEmblem } from '../world/RankEmblem';
import { PostMatch } from '../world/PostMatch';
import { nationOvr } from '../../state/tournaments';
import type { Badge } from '../api';
import { createElement } from 'react';
import type { Kit } from '../../data/nations';
import { equippedKit } from '../../state/locker';
import { nationTeam } from '../../state/teams';
import { randomModifier } from '../../game/engine/fun';
import { addLadderPoints } from '../ladder';

// ---------------------------------------------------------------- rooms (server)
async function createRoom(): Promise<string> {
  const { data, error } = await (await sb()).rpc('create_live_room');
  if (error) throw new Error(errText(error));
  return data as string;
}
async function joinRoom(code: string): Promise<string> {
  const { data, error } = await (await sb()).rpc('join_live_room', { p_code: code });
  if (error) throw new Error(errText(error));
  return data as string;
}
async function inviteLive(to: string, code: string) {
  const { error } = await (await sb()).rpc('invite_live', { p_to: to, p_code: code });
  if (error) throw new Error(errText(error));
}

type Pick = { team: string; ready: boolean; kit?: Kit };
// the room survives the hop into the match screen
let current: { link: LiveLink; host: string } | null = null;

/** Live 1v1 with a friend (beta): room code or invite, both pick a team, ready up, play. */
export function LiveTab({ go, autoInvite }: { go: Go; autoInvite?: string }) {
  const o = useOnline();
  const me = o.me!;
  const [code, setCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [room, setRoom] = useState<{ code: string; role: 'host' | 'guest'; host: string } | null>(null);
  const [peer, setPeer] = useState<{ id: string; name: string; rp: number; badge?: Badge } | null>(null);
  const [vs, setVs] = useState<{ s: LiveSetup; role: 'host' | 'guest' } | null>(null);
  const [mine, setMine] = useState<Pick>({ team: getProfile().lastQuick?.home ?? 'NZL', ready: false });
  const [theirs, setTheirs] = useState<Pick | null>(null);
  const [opts, setOpts] = useState({ sevens: true, halfMinutes: 3, blitz: false, chaos: false });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const started = useRef(false);
  const link = current?.link;

  // invites in the last 30 minutes
  const invites = o.notifications.filter((n) => n.kind === 'live' && Date.now() - new Date(n.created_at).getTime() < 30 * 60000);

  const open = async (c: string, role: 'host' | 'guest', host: string) => {
    if (current) await current.link.close();
    const l = new LiveLink(c, role, me.id);
    current = { link: l, host };
    l.onChange = () => tick((x) => x + 1);
    l.onMsg = (m) => {
      if (m.k === 'pick') {
        setTheirs({ team: m.team as string, ready: !!m.ready, kit: m.kit as Kit | undefined });
        setPeer({ id: m.id as string, name: m.name as string, rp: Number(m.rp ?? 0), badge: m.badge as Badge | undefined });
      } else if (m.k === 'opts') setOpts(m.o as typeof opts);
      else if (m.k === 'start') startMatch(m.s as LiveSetup, l);
      else if (m.k === 'bye') {
        setPeer(null);
        setTheirs(null);
        setMsg('Your friend left the room');
      }
    };
    await l.open();
    setRoom({ code: c, role, host });
  };

  // both phones: the VS card, then kick-off
  const startMatch = (s: LiveSetup, l: LiveLink) => {
    if (started.current) return;
    started.current = true;
    audio.bass();
    setVs({ s, role: l.role });
    setTimeout(() => kickOff(s, l), 2600);
  };
  const kickOff = (s: LiveSetup, l: LiveLink) => {
    const live = new LiveMatch(l, s);
    current = null;
    const opp = l.role === 'host' ? s.guestName : s.hostName;
    const oppId = l.role === 'host' ? s.guestId : s.hostId;
    go({
      name: 'match',
      cfg: liveConfig(s, l.role),
      back: { name: 'online', tab: 'live' },
      live,
      onFinish: (r) => {
        reportMatch({ us: r.userScore, them: r.cpuScore, tries: r.userTries, tackles: r.user.tackles, conversions: 0, dropGoals: 0, penalties: 0 });
        const won = r.userScore > r.cpuScore;
        const draw = r.userScore === r.cpuScore;
        const rp = addRp(won ? 40 : draw ? 15 : -20, `Live v ${opp}`);
        addLadderPoints(won ? 40 : draw ? 15 : 5, 'Live');
        noteH2h(oppId, r.userScore, r.cpuScore);
        return {
          title: won ? `You beat ${opp}!` : draw ? `Draw with ${opp}` : `${opp} won`,
          lines: [`${r.userScore}-${r.cpuScore} · live ${s.sevens ? 'Sevens' : 'Fifteens'}`],
          coins: won ? 300 : 100,
          extra: createElement(PostMatch, { rp, match: r.match ?? null, me: me.username, opp }),
          actions: [{ label: 'Rematch', primary: true, run: () => go({ name: 'online', tab: 'live' }) }],
        };
      },
    });
  };

  // tell the other phone what we've picked whenever it changes (and when they arrive)
  useEffect(() => {
    if (!room || !link) return;
    link.send({ k: 'pick', id: me.id, name: me.username, rp: getRank().rp, badge: me.badge, kit: equippedKit(nationTeam(mine.team).kit), ...mine });
    if (room.role === 'host') link.send({ k: 'opts', o: opts });
  }, [room, mine, opts, link?.peerHere]); // eslint-disable-line react-hooks/exhaustive-deps

  // host: both ready, go
  useEffect(() => {
    if (!room || room.role !== 'host' || !link || !peer || !theirs?.ready || !mine.ready) return;
    const s: LiveSetup = { code: room.code, hostId: me.id, guestId: peer.id, hostName: me.username, guestName: peer.name, hostTeam: mine.team, guestTeam: theirs.team, seed: Math.floor(Math.random() * 2 ** 31), sevens: opts.sevens, halfMinutes: opts.halfMinutes, hostRp: getRank().rp, guestRp: peer.rp, blitz: opts.blitz, chaos: opts.chaos ? randomModifier() : undefined, hostKit: equippedKit(nationTeam(mine.team).kit), guestKit: theirs.kit };
    link.send({ k: 'start', s });
    // give the guest a moment to get the message before both screens switch
    setTimeout(() => startMatch(s, link), 300);
  }, [room, peer, theirs?.ready, mine.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // from the lobby: "Invite to Live Match" on a friend
  const invited = useRef(false);
  useEffect(() => {
    if (autoInvite && !invited.current) {
      invited.current = true;
      void invite(autoInvite);
    }
  }, [autoInvite]); // eslint-disable-line react-hooks/exhaustive-deps

  // leaving the tab without starting closes the room
  useEffect(
    () => () => {
      if (!started.current && current) {
        void current.link.close();
        current = null;
      }
    },
    [],
  );

  const host = async () => {
    setBusy(true);
    setMsg('');
    try {
      const c = await createRoom();
      setCode(c);
      await open(c, 'host', me.id);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };
  const join = async (c: string) => {
    setBusy(true);
    setMsg('');
    try {
      const h = await joinRoom(c.toUpperCase());
      await open(c.toUpperCase(), 'guest', h);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };
  const invite = async (to: string) => {
    try {
      let c = room?.code;
      if (!c) {
        c = await createRoom();
        setCode(c);
        await open(c, 'host', me.id);
      }
      await inviteLive(to, c);
      setMsg(`Invite sent to ${nameOf(to)}`);
      audio.coin();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const onlineFriends = o.friends.filter((f) => o.online.has(f.id));

  if (!room)
    return (
      <div className="ut-list">
        <div className="ut-panel">
          <h3 className="ut-h" style={{ marginTop: 0 }}>
            Play a friend live <span className="on-beta">BETA</span>
          </h3>
          <p className="ut-muted">Real time, one phone each. Sevens by default (quick matches, lots of space). Share your room code: anyone with it can join (one opponent per room).</p>
          <div className="ut-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="ut-btn primary" disabled={busy} onClick={() => void host()}>
              Create a room
            </button>
            <input className="on-input" aria-label="Room code" placeholder="Room code" maxLength={4} value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} style={{ width: 120 }} />
            <button className="ut-btn" disabled={busy || joinCode.length !== 4} onClick={() => void join(joinCode)}>
              Join
            </button>
          </div>
          {msg && <p className="on-err">{msg}</p>}
        </div>
        {invites.length > 0 && (
          <div className="ut-panel">
            <b>Invites</b>
            {invites.map((n) => (
              <div key={n.id} className="ut-item">
                <span className="grow">
                  {String(n.body.from)} invited you · room {String(n.body.room)}
                </span>
                <button className="ut-btn small primary" onClick={() => void join(String(n.body.room))}>
                  Join
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="ut-panel">
          <b>Friends online</b>
          {onlineFriends.length === 0 && <p className="ut-muted">No friends online right now. Create a room and send them the code.</p>}
          {onlineFriends.map((f) => (
            <div key={f.id} className="ut-item">
              <MiniBadge p={f} size={22} />
              <span className="grow">{f.username}</span>
              <button className="ut-btn small primary" onClick={() => void invite(f.id)}>
                Invite
              </button>
            </div>
          ))}
        </div>
      </div>
    );

  const l = link;
  const here = !!l?.peerHere && !!peer;
  return (
    <div className="ut-list">
      {vs && <LiveVs s={vs.s} role={vs.role} meBadge={me.badge} peer={peer} ping={l?.rtt ?? 0} />}
      <div className={`ow-match ${here ? 'found' : ''}`}>
        <div className="ow-radar" aria-hidden>
          <span className="ow-radar-me">
            <MiniBadge p={me} size={40} />
          </span>
        </div>
        <div className="ow-match-txt">
          <small className="ow-label">{here ? 'Opponent found' : room.role === 'host' ? 'Searching' : 'Connecting'}</small>
          <b className="ow-h">{here ? peer!.name : room.role === 'host' ? 'Waiting for a friend…' : 'Joining the room…'}</b>
          {here && (
            <span className="ow-mono">
              <RankEmblem tier={tierOf(peer!.rp).id} size={16} still /> {tierOf(peer!.rp).id} · H2H {h2h(peer!.id).w}-{h2h(peer!.id).d}-{h2h(peer!.id).l}
            </span>
          )}
        </div>
        {here && (
          <span className="ow-match-peer">
            <MiniBadge p={{ badge: peer!.badge ?? null }} size={52} />
          </span>
        )}
      </div>
      <div className="ut-panel">
        <div className="ut-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <small className="ut-muted">ROOM CODE</small>
            <div className="live-code">{room.code || code}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div>{here ? <b>{peer!.name} is here</b> : <span className="ut-muted">{room.role === 'host' ? 'Waiting for your friend… send them the code' : 'Connecting to the host…'}</span>}</div>
            <small className="ut-muted">
              {l?.transport === 'p2p' ? 'Direct connection' : l?.transport === 'relay' ? 'Relay connection (a bit slower)' : here ? 'Setting up the connection…' : ''}
              {l?.rtt ? ` · ${Math.round(l.rtt)} ms` : ''}
            </small>
          </div>
        </div>
        {room.role === 'host' && (
          <div className="ut-row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <button className={`ut-btn small ${opts.blitz ? 'primary' : ''}`} onClick={() => setOpts({ ...opts, blitz: !opts.blitz })}>
              ⚡ Blitz 90s
            </button>
            <button className={`ut-btn small ${opts.chaos ? 'primary' : ''}`} onClick={() => setOpts({ ...opts, chaos: !opts.chaos })}>
              🎰 Chaos
            </button>
            <button className={`ut-btn small ${opts.sevens ? 'primary' : ''}`} onClick={() => setOpts({ ...opts, sevens: true, halfMinutes: Math.min(opts.halfMinutes, 3) })}>
              Sevens
            </button>
            <button className={`ut-btn small ${!opts.sevens ? 'primary' : ''}`} onClick={() => setOpts({ ...opts, sevens: false })}>
              Fifteens
            </button>
            {[2, 3, 5].filter((m) => !opts.sevens || m <= 3).map((m) => (
              <button key={m} className={`ut-btn small ${opts.halfMinutes === m ? 'primary' : ''}`} onClick={() => setOpts({ ...opts, halfMinutes: m })}>
                {m} min halves
              </button>
            ))}
          </div>
        )}
        {room.role === 'guest' && <div className="ut-muted" style={{ marginTop: 6 }}>{opts.blitz ? 'Blitz 90s' : `${opts.sevens ? 'Sevens' : 'Fifteens'} · ${opts.halfMinutes} min halves`}{opts.chaos ? ' · Chaos' : ''} (the host picks)</div>}
      </div>
      <div className="on-grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="ut-panel">
          <b>Your team</b> {mine.ready && <span className="ut-chip good">Ready</span>}
          <select className="on-input" aria-label="Your team" value={mine.team} disabled={mine.ready} onChange={(e) => setMine({ ...mine, team: e.target.value })} style={{ marginTop: 6 }}>
            {NATIONS.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
          <button className={`ut-btn ${mine.ready ? '' : 'primary'}`} style={{ marginTop: 8, width: '100%' }} disabled={!here} onClick={() => (audio.click(), setMine({ ...mine, ready: !mine.ready }))}>
            {mine.ready ? 'Not ready' : 'Ready'}
          </button>
        </div>
        <div className="ut-panel">
          <b>{peer?.name ?? 'Friend'}</b> {theirs?.ready && <span className="ut-chip good">Ready</span>}
          <div style={{ marginTop: 10, fontSize: 18, fontWeight: 900 }}>{theirs ? (NATIONS.find((n) => n.id === theirs.team)?.name ?? theirs.team) : '…'}</div>
          <small className="ut-muted">{theirs ? (theirs.ready ? 'Ready to go' : 'Picking a team') : 'Not here yet'}</small>
        </div>
      </div>
      {msg && <p className="on-err">{msg}</p>}
      <button
        className="ut-btn"
        onClick={() => {
          void current?.link.close();
          current = null;
          setRoom(null);
          setPeer(null);
          setTheirs(null);
          setMine({ ...mine, ready: false });
        }}
      >
        Leave room
      </button>
    </div>
  );
}

/** VS: both badges and rank emblems meet in the middle; squad ratings, head-to-head, ping. */
function LiveVs({ s, role, meBadge, peer, ping }: { s: LiveSetup; role: 'host' | 'guest'; meBadge: Badge | null; peer: { id: string; name: string; rp: number; badge?: Badge } | null; ping: number }) {
  const meName = role === 'host' ? s.hostName : s.guestName;
  const meTeam = role === 'host' ? s.hostTeam : s.guestTeam;
  const oppTeam = role === 'host' ? s.guestTeam : s.hostTeam;
  const rec = peer ? h2h(peer.id) : { w: 0, d: 0, l: 0 };
  const mine = tierOf(getRank().rp).id;
  const theirs = tierOf(peer?.rp ?? 0).id;
  return (
    <div className="ow-vs">
      <div className="ow-vs-side l">
        <MiniBadge p={{ badge: meBadge }} size={86} />
        <RankEmblem tier={mine} size={40} />
        <b>{meName}</b>
        <small className="ow-mono">Squad {nationOvr(meTeam)}</small>
      </div>
      <div className="ow-vs-mid">
        <span className="ow-vs-word">VS</span>
        <small className="ow-mono">H2H {rec.w}-{rec.d}-{rec.l}</small>
        <small className="ow-mono">{ping ? `${Math.round(ping)} ms` : '…'} · {s.sevens ? 'Sevens' : 'Fifteens'}</small>
      </div>
      <div className="ow-vs-side r">
        <MiniBadge p={{ badge: peer?.badge ?? null }} size={86} />
        <RankEmblem tier={theirs} size={40} />
        <b>{peer?.name ?? 'Opponent'}</b>
        <small className="ow-mono">Squad {nationOvr(oppTeam)}</small>
      </div>
    </div>
  );
}
