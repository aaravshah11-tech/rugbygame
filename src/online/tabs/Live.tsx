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

type Pick = { team: string; ready: boolean };
// the room survives the hop into the match screen
let current: { link: LiveLink; host: string } | null = null;

/** Live 1v1 with a friend (beta): room code or invite, both pick a team, ready up, play. */
export function LiveTab({ go }: { go: Go }) {
  const o = useOnline();
  const me = o.me!;
  const [code, setCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [room, setRoom] = useState<{ code: string; role: 'host' | 'guest'; host: string } | null>(null);
  const [peer, setPeer] = useState<{ id: string; name: string } | null>(null);
  const [mine, setMine] = useState<Pick>({ team: getProfile().lastQuick?.home ?? 'NZL', ready: false });
  const [theirs, setTheirs] = useState<Pick | null>(null);
  const [opts, setOpts] = useState({ sevens: true, halfMinutes: 3 });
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
        setTheirs({ team: m.team as string, ready: !!m.ready });
        setPeer({ id: m.id as string, name: m.name as string });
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

  const startMatch = (s: LiveSetup, l: LiveLink) => {
    if (started.current) return;
    started.current = true;
    const live = new LiveMatch(l, s);
    current = null;
    const opp = l.role === 'host' ? s.guestName : s.hostName;
    go({
      name: 'match',
      cfg: liveConfig(s, l.role),
      back: { name: 'online', tab: 'live' },
      live,
      onFinish: (r) => {
        reportMatch({ us: r.userScore, them: r.cpuScore, tries: r.userTries, tackles: r.user.tackles, conversions: 0, dropGoals: 0, penalties: 0 });
        const won = r.userScore > r.cpuScore;
        return { title: won ? `You beat ${opp}!` : r.userScore === r.cpuScore ? `Draw with ${opp}` : `${opp} won`, lines: [`${r.userScore}-${r.cpuScore} · live ${s.sevens ? 'Sevens' : 'Fifteens'}`], coins: won ? 300 : 100 };
      },
    });
  };

  // tell the other phone what we've picked whenever it changes (and when they arrive)
  useEffect(() => {
    if (!room || !link) return;
    link.send({ k: 'pick', id: me.id, name: me.username, ...mine });
    if (room.role === 'host') link.send({ k: 'opts', o: opts });
  }, [room, mine, opts, link?.peerHere]); // eslint-disable-line react-hooks/exhaustive-deps

  // host: both ready, go
  useEffect(() => {
    if (!room || room.role !== 'host' || !link || !peer || !theirs?.ready || !mine.ready) return;
    const s: LiveSetup = { code: room.code, hostId: me.id, guestId: peer.id, hostName: me.username, guestName: peer.name, hostTeam: mine.team, guestTeam: theirs.team, seed: Math.floor(Math.random() * 2 ** 31), sevens: opts.sevens, halfMinutes: opts.halfMinutes };
    link.send({ k: 'start', s });
    // give the guest a moment to get the message before both screens switch
    setTimeout(() => startMatch(s, link), 300);
  }, [room, peer, theirs?.ready, mine.ready]); // eslint-disable-line react-hooks/exhaustive-deps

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
            <button className={`ut-btn small ${opts.sevens ? 'primary' : ''}`} onClick={() => setOpts({ sevens: true, halfMinutes: Math.min(opts.halfMinutes, 3) })}>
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
        {room.role === 'guest' && <div className="ut-muted" style={{ marginTop: 6 }}>{opts.sevens ? 'Sevens' : 'Fifteens'} · {opts.halfMinutes} min halves (the host picks)</div>}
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
