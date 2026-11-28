import { useEffect } from 'react';
import { connect, friendsOnline, unread, useOnline } from './api';

/** The big ONLINE tile next to PLAY and Ultimate Team: friends online and a red badge for news. */
export function OnlineTile({ onOpen }: { onOpen: () => void }) {
  const o = useOnline();
  useEffect(() => void connect(), []);
  const badge = unread(['challenge', 'trade', 'league', 'squad_match']);
  const sub =
    o.status === 'disabled' ? 'Not set up' : o.status === 'offline' ? 'Offline' : o.status === 'connecting' ? 'Connecting…' : o.status === 'noprofile' ? 'Make your online name' : `${friendsOnline()} friend${friendsOnline() === 1 ? '' : 's'} online`;
  return (
    <button className={`on-hero ${o.status === 'offline' || o.status === 'disabled' ? 'off' : ''}`} onClick={onOpen} aria-label="Online">
      <span className="on-hero-ring" />
      {badge > 0 && <span className="on-hero-badge">{badge}</span>}
      <span className="on-hero-label">Friends · leagues · trades</span>
      <span className="on-hero-title">Online</span>
      <span className="on-hero-sub">
        <i className={`on-dot ${o.status === 'ready' && friendsOnline() > 0 ? 'on' : ''}`} /> {sub}
      </span>
    </button>
  );
}
