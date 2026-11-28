import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { audio } from '../util/audio';
import '../ut/ut.css';
import './online.css';
import { ClubBadge, TopBar } from '../ut/ui';
import { connect, createProfile, EMOTES, friendsOnline, markRead, notificationText, sendEmote, unread, useOnline, addFriend, type Badge, type OnlineProfile } from './api';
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
export function MiniBadge({ p, size = 26 }: { p: Pick<OnlineProfile, 'badge'>; size?: number }) {
  const b = p.badge ?? ({} as Badge);
  return <ClubBadge c={{ shape: (b.shape as 'shield') ?? 'shield', c1: b.c1 ?? '#0e1b45', c2: b.c2 ?? '#c6ff1a', emblem: (b.emblem as 'bolt') ?? 'bolt' }} size={size} />;
}

const SWATCH = ['#0e1b45', '#b3122e', '#0f7a3c', '#111111', '#f2c230', '#5b2a86', '#e2621b', '#ffffff', '#1e8bc3', '#6d1830', '#c6ff1a', '#2ee6c1'];

function CreateAccount() {
  const [name, setName] = useState('');
  const [badge, setBadge] = useState<Badge>({ c1: '#0e1b45', c2: '#c6ff1a', shape: 'shield', emblem: 'bolt' });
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
  const [tab, setTab] = useState<OnlineTab>(initial ?? (challenge ? 'challenges' : 'boards'));
  const [inbox, setInbox] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  useEffect(() => void connect(), []);
  // keep what friends see up to date: your squad, UT rating, Rivals division
  useEffect(() => {
    if (o.status === 'ready') void syncMySquad().catch(() => {});
  }, [o.status]);
  const back = () => go({ name: 'menu' });
  if (!onlineConfigured)
    return (
      <div className="ut-root">
        <TopBar title="Online" onBack={back} />
        <div className="ut-body">
          <div className="ut-panel">
            <h2 className="ut-h" style={{ marginTop: 0 }}>Online isn't set up yet</h2>
            <p className="ut-muted">This copy of Try Line has no online server. The owner needs to add the Supabase keys (see the setup guide). Everything else in the game works as normal.</p>
          </div>
        </div>
      </div>
    );
  if (o.status === 'connecting' || o.status === 'offline')
    return (
      <div className="ut-root">
        <TopBar title="Online" onBack={back} />
        <div className="ut-body">
          <div className="ut-panel" style={{ textAlign: 'center' }}>
            <h2 className="ut-h" style={{ justifyContent: 'center', marginTop: 0 }}>{o.status === 'offline' ? 'Offline' : 'Connecting…'}</h2>
            {o.status === 'offline' && (
              <>
                <p className="ut-muted">No connection to the online server{o.error ? ` (${o.error})` : ''}. The rest of the game still works.</p>
                <button className="ut-btn primary" onClick={() => void connect(true)}>
                  Try again
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  if (o.status === 'noprofile' || !o.me)
    return (
      <div className="ut-root">
        <TopBar title="Online" sub="Try Line" onBack={back} />
        <CreateAccount />
      </div>
    );
  const n = unread();
  return (
    <div className="ut-root">
      <TopBar
        title="Online"
        sub={o.me.username}
        onBack={back}
        right={
          <button className="on-bell" aria-label="Notifications" onClick={() => setInbox(true)}>
            🔔{n > 0 && <i>{n}</i>}
          </button>
        }
      />
      <div className="on-layout">
        <div className="on-main">
          <div className="ut-tabs">
            {TABS.map((t) => {
              const b = t.badge ? unread(t.badge) : 0;
              return (
                <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => (audio.click(), setTab(t.id))}>
                  {t.label}
                  {t.id === 'live' && <span className="on-beta">BETA</span>}
                  {b > 0 && <span className="on-tabbadge">{b}</span>}
                </button>
              );
            })}
          </div>
          <div className="on-tabbody">
            {tab === 'boards' && <Leaderboards onProfile={setViewing} />}
            {tab === 'profile' && <ProfileTab id={viewing ?? o.me.id} onBack={viewing ? () => setViewing(null) : undefined} go={go} />}
            {tab === 'challenges' && <ChallengesTab go={go} open={challenge} />}
            {tab === 'league' && <LeagueTab go={go} />}
            {tab === 'squads' && <SquadsTab go={go} />}
            {tab === 'trading' && <TradingTab />}
            {tab === 'events' && <EventsTab go={go} />}
            {tab === 'live' && <LiveTab go={go} />}
          </div>
        </div>
        <FriendsPanel
          onOpen={(id) => {
            setViewing(id);
            setTab('profile');
          }}
        />
      </div>
      {inbox && <Inbox onClose={() => setInbox(false)} />}
    </div>
  );
}
