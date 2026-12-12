import { BRAND, brandName } from '../brand';
import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { audio } from '../util/audio';
import '../ut/ut.css';
import './online.css';
import { ClubBadge, TopBar } from '../ut/ui';
import { connect, createProfile, EMOTES, friendsOnline, markRead, notificationText, sendEmote, unread, useOnline, addFriend, type Badge } from './api';
import { onlineConfigured } from './client';
import { bump } from './achievements';
import { Leaderboards } from './tabs/Leaderboards';
import { ProfileTab } from './tabs/Profile';
import { ChallengesTab } from './tabs/Challenges';
import { LeagueTab } from './tabs/League';
import { SquadsTab, syncMySquad } from './tabs/Squads';
import { TradingTab } from './tabs/Trading';
import { EventsTab } from './tabs/Events';
import { LiveTab } from './tabs/Live';
import { Lobby } from './world/Lobby';
import { OnlineIntro, introPlayed } from './world/Intro';
import { SeasonPage } from './world/Season';
import { LadderPage } from './world/Ladder';
import { RankEmblem } from './world/RankEmblem';
import { getRank, tierOf } from './rank';
import { reduceMotion } from '../state/store';
import { IconBell } from '../ui/icons';
import './world/world.css';

export type OnlineTab = 'live' | 'challenges' | 'boards' | 'league' | 'squads' | 'trading' | 'events' | 'profile';
const TABS: { id: OnlineTab; label: string; badge?: string[] }[] = [
  { id: 'live', label: 'Live Match', badge: ['live'] },
  { id: 'challenges', label: 'Challenges', badge: ['challenge'] },
  { id: 'boards', label: 'Leaderboards' },
  { id: 'league', label: 'Friends League', badge: ['league'] },
  { id: 'squads', label: 'Friend Squads', badge: ['squad_match'] },
  { id: 'trading', label: 'Trading', badge: ['trade'] },
  { id: 'events', label: 'Events' },
  { id: 'profile', label: 'Profile', badge: ['friend', 'emote'] },
];

/** a username + club badge colours: the only things other players see about you */
export function MiniBadge({ p, size = 26 }: { p: { badge?: Badge | null }; size?: number }) {
  const b = p.badge ?? ({} as Badge);
  return <ClubBadge c={{ shape: (b.shape as 'shield') ?? 'shield', c1: b.c1 ?? '#0e1b45', c2: b.c2 ?? '#eb8f48', emblem: (b.emblem as 'bolt') ?? 'bolt' }} size={size} />;
}

const SWATCH = ['#0e1b45', '#b3122e', '#0f7a3c', '#111111', '#f2c230', '#5b2a86', '#e2621b', '#ffffff', '#1e8bc3', '#6d1830', '#eb8f48', '#2ee6c1'];

function CreateAccount() {
  const [name, setName] = useState('');
  const [badge, setBadge] = useState<Badge>({ c1: '#0e1b45', c2: '#eb8f48', shape: 'shield', emblem: 'bolt' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = /^[A-Za-z0-9_ ]{3,16}$/.test(name.trim());
  return (
    <div className="ut-body" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 18, alignItems: 'center' }}>
      <div style={{ display: 'grid', placeItems: 'center', gap: 6 }}>
        <MiniBadge p={{ badge }} size={110} />
        <b className="on-name">{name.trim() || 'Your name'}</b>
      </div>
      <div className="ut-panel">
        <h2 className="ut-h" style={{ marginTop: 0 }}>Make your online name</h2>
        <p className="ut-muted">Friends see your username, badge and game stats only. No real names, no chat, no location. Use a nickname, not your real name.</p>
        <input className="on-input" aria-label="Username" placeholder="Username (3-16 letters or numbers)" maxLength={16} value={name} onChange={(e) => setName(e.target.value.replace(/[^A-Za-z0-9_ ]/g, ''))} />
        <div className="ut-muted" style={{ margin: '8px 0 4px' }}>Badge colours</div>
        {(['c1', 'c2'] as const).map((k) => (
          <div key={k} className="ut-row" style={{ marginBottom: 6 }}>
            {SWATCH.map((c) => (
              <button key={c} aria-label={`${k} ${c}`} onClick={() => setBadge({ ...badge, [k]: c })} className="on-swatch" style={{ background: c, outline: badge[k] === c ? '3px solid #fff' : undefined }} />
            ))}
          </div>
        ))}
        {err && <p className="on-err">{err}</p>}
        <button
          className="ut-btn primary"
          disabled={!valid || busy}
          onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              await createProfile(name, badge);
              audio.coin();
            } catch (e) {
              setErr((e as Error).message);
            }
            setBusy(false);
          }}
        >
          {busy ? 'Creating…' : 'Create account'}
        </button>
      </div>
    </div>
  );
}

/** Friends down the side: online dots, add by code, quick-react emotes. */
function FriendsPanel({ onOpen }: { onOpen: (id: string) => void }) {
  const o = useOnline();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [emoteFor, setEmoteFor] = useState<string | null>(null);
  const sorted = [...o.friends].sort((a, b) => Number(o.online.has(b.id)) - Number(o.online.has(a.id)));
  return (
    <div className="on-friends ut-panel">
      <div className="ut-row" style={{ justifyContent: 'space-between' }}>
        <b>Friends</b>
        <span className="ut-chip good">{friendsOnline()} online</span>
      </div>
      <div className="on-code">
        Your code <b>{o.me?.friend_code}</b>
      </div>
      <div className="ut-row" style={{ gap: 4, flexWrap: 'nowrap' }}>
        <input className="on-input" aria-label="Friend code" placeholder="Add by code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} style={{ minWidth: 0 }} />
        <button
          className="ut-btn small primary"
          disabled={code.length !== 6}
          onClick={async () => {
            try {
              const f = await addFriend(code);
              setMsg(`Added ${f.username}`);
              setCode('');
              audio.coin();
            } catch (e) {
              setMsg((e as Error).message);
            }
          }}
        >
          Add
        </button>
      </div>
      {msg && <div className="ut-muted" style={{ marginTop: 4 }}>{msg}</div>}
      <div className="on-flist">
        {sorted.length === 0 && <p className="ut-muted">Share your code with your friends, or add theirs.</p>}
        {sorted.map((f) => (
          <div key={f.id} className="on-friend">
            <button className="on-friend-main" onClick={() => onOpen(f.id)}>
              <MiniBadge p={f} size={24} />
              <span>{f.username}</span>
              <i className={`on-dot ${o.online.has(f.id) ? 'on' : ''}`} aria-label={o.online.has(f.id) ? 'online' : 'offline'} />
            </button>
            <button className="ut-btn small" aria-label={`React to ${f.username}`} onClick={() => setEmoteFor(emoteFor === f.id ? null : f.id)}>
              👏
            </button>
            {emoteFor === f.id && (
              <div className="on-emotes">
                {EMOTES.map((e) => (
                  <button
                    key={e}
                    onClick={async () => {
                      setEmoteFor(null);
                      try {
                        await sendEmote(f.id, e);
                        bump('emotes');
                        setMsg(`Sent ${e} to ${f.username}`);
                      } catch (er) {
                        setMsg((er as Error).message);
                      }
                    }}
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Inbox({ onClose }: { onClose: () => void }) {
  const o = useOnline();
  useEffect(() => () => void markRead().catch(() => {}), []);
  return (
    <div className="ut-sheet" onClick={onClose}>
      <div className="ut-panel" onClick={(e) => e.stopPropagation()}>
        <div className="ut-row" style={{ justifyContent: 'space-between' }}>
          <h2 className="ut-h" style={{ margin: 0 }}>Notifications</h2>
          <button className="ut-btn small" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="ut-list" style={{ marginTop: 8 }}>
          {o.notifications.length === 0 && <p className="ut-muted">Nothing yet.</p>}
          {o.notifications.map((n) => (
            <div key={n.id} className={`ut-item ${n.read ? 'done' : ''}`}>
              <span className="grow">{notificationText(n)}</span>
              <small className="ut-muted">{new Date(n.created_at).toLocaleDateString()}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OnlineHub({ go, tab: initial, challenge }: { go: Go; tab?: OnlineTab; challenge?: string }) {
  const o = useOnline();
  const [view, setView] = useState<OnlineTab | 'lobby' | 'season' | 'ladder'>(initial ?? (challenge ? 'challenges' : 'lobby'));
  const [inbox, setInbox] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | undefined>();
  const [intro, setIntro] = useState(() => !introPlayed() && !reduceMotion() && !initial && !challenge);
  useEffect(() => void connect(), []);
  // keep what friends see up to date: your squad, UT rating, Rivals division
  useEffect(() => {
    if (o.status === 'ready') void syncMySquad().catch(() => {});
  }, [o.status]);
  const back = () => (audio.whoosh(0.3), go({ name: 'menu' }));
  const shell = (title: string, body: React.ReactNode) => (
    <div className="ut-root on-world">
      <div className="ow-top">
        <button className="ow-back" aria-label="Back" onClick={back}>
          ‹
        </button>
        <div className="ow-word">
          {BRAND.name} <b>ONLINE</b>
        </div>
        <div className="grow" />
        <small className="ow-mono">{title}</small>
      </div>
      <div className="ut-body">{body}</div>
    </div>
  );
  if (!onlineConfigured)
    return shell(
      'Offline',
      <div className="ow-panel">
        <h2 className="ow-h">Online isn't set up yet</h2>
        <p className="ow-muted">This copy of {brandName()} has no online server. The owner needs to add the Supabase keys (see the setup guide). Everything else in the game works as normal.</p>
      </div>,
    );
  if (o.status === 'connecting' || o.status === 'offline')
    return shell(
      o.status === 'offline' ? 'Offline' : 'Connecting',
      <div className="ow-panel" style={{ textAlign: 'center' }}>
        {o.status === 'connecting' && <div className="ow-radar small" aria-hidden />}
        <h2 className="ow-h">{o.status === 'offline' ? 'Offline' : 'Connecting…'}</h2>
        {o.status === 'offline' && (
          <>
            <p className="ow-muted">No connection to the online server{o.error ? ` (${o.error})` : ''}. The rest of the game still works.</p>
            <button className="ow-btn primary" onClick={() => void connect(true)}>
              Try again
            </button>
          </>
        )}
      </div>,
    );
  if (o.status === 'noprofile' || !o.me)
    return (
      <div className="ut-root on-world">
        <TopBar title="Online" sub={brandName()} onBack={back} />
        <CreateAccount />
      </div>
    );
  const n = unread();
  const open = (t: OnlineTab | 'season' | 'ladder', opts?: { friend?: string; invite?: string }) => {
    if (t === 'profile') setViewing(opts?.friend ?? null);
    setInvite(opts?.invite);
    setView(t);
  };
  const page = TABS.find((t) => t.id === view);
  const me = o.me;
  return (
    <div className="ut-root on-world">
      {intro && <OnlineIntro onDone={() => setIntro(false)} />}
      <div className="ow-top">
        <button className="ow-back" aria-label="Back" onClick={() => (view === 'lobby' ? back() : (audio.blip(false), setView('lobby')))}>
          ‹
        </button>
        <div className="ow-word">
          {BRAND.name} <b>ONLINE</b>
        </div>
        {view !== 'lobby' && <span className="ow-crumb">{view === 'season' ? 'Season & Ranks' : view === 'ladder' ? 'Monthly Ladder' : page?.label}</span>}
        <div className="grow" />
        <button className="ow-chip" onClick={() => (audio.blip(), setView('season'))} aria-label="Season and ranks">
          <RankEmblem tier={tierOf(getRank().rp).id} size={20} still />
          <span className="ow-mono">{getRank().rp} RP</span>
        </button>
        <button className="ow-bell" aria-label="Notifications" onClick={() => (audio.blip(), setInbox(true))}>
          <IconBell className="ic" />
          {n > 0 && <i>{n}</i>}
        </button>
        <span className="ow-me-chip">
          <MiniBadge p={me} size={28} />
        </span>
      </div>
      {view === 'lobby' ? (
        <Lobby open={open} onFriends={() => setFriendsOpen(true)} />
      ) : (
        <div className="ut-body ow-page" key={view}>
          {view === 'season' && <SeasonPage />}
          {view === 'ladder' && <LadderPage />}
          {view === 'boards' && <Leaderboards onProfile={(id) => open('profile', { friend: id })} />}
          {view === 'profile' && <ProfileTab id={viewing ?? me.id} onBack={viewing ? () => setViewing(null) : undefined} go={go} />}
          {view === 'challenges' && <ChallengesTab go={go} open={challenge} />}
          {view === 'league' && <LeagueTab go={go} />}
          {view === 'squads' && <SquadsTab go={go} />}
          {view === 'trading' && <TradingTab />}
          {view === 'events' && <EventsTab go={go} />}
          {view === 'live' && <LiveTab go={go} autoInvite={invite} />}
        </div>
      )}
      {friendsOpen && (
        <div className="ow-sheet" onClick={() => setFriendsOpen(false)}>
          <div className="ow-sheet-card wide" onClick={(e) => e.stopPropagation()}>
            <FriendsPanel
              onOpen={(id) => {
                setFriendsOpen(false);
                open('profile', { friend: id });
              }}
            />
          </div>
        </div>
      )}
      {inbox && <Inbox onClose={() => setInbox(false)} />}
    </div>
  );
}
