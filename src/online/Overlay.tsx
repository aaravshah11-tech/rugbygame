import { useEffect, useRef, useState } from 'react';
import { audio } from '../util/audio';
import { connect, getOnline, notificationText, onNotification, type Notification } from './api';
import { check, onUnlock, type Achievement, type Tier } from './achievements';

/**
 * Pop-ups that float over any screen: online notifications ("George beat your kicking
 * score!") when you open the game and as they arrive, and achievement unlocks.
 * Held back during matches and shown once you're out.
 */
export function OnlineOverlay({ inMatch }: { inMatch: boolean }) {
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [ach, setAch] = useState<{ a: Achievement; t: Tier } | null>(null);
  const queue = useRef<{ text: string }[]>([]);
  const achQ = useRef<{ a: Achievement; t: Tier }[]>([]);
  const shown = useRef(new Set<number>());
  const push = (text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };
  // connect on start; show the unread ones once
  useEffect(() => {
    void connect().then(() => {
      const fresh = getOnline().notifications.filter((n) => !n.read).slice(0, 3);
      fresh.forEach((n, i) => {
        shown.current.add(n.id);
        setTimeout(() => (inMatchRef.current ? queue.current.push({ text: notificationText(n) }) : push(notificationText(n))), 1200 + i * 900);
      });
    });
    const off1 = onNotification((n: Notification) => {
      if (shown.current.has(n.id)) return;
      shown.current.add(n.id);
      if (inMatchRef.current) queue.current.push({ text: notificationText(n) });
      else push(notificationText(n));
    });
    const off2 = onUnlock((a, t) => {
      if (inMatchRef.current) achQ.current.push({ a, t });
      else show(a, t);
    });
    // achievements earned offline / on another screen
    setTimeout(check, 2500);
    return () => {
      off1();
      off2();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const inMatchRef = useRef(inMatch);
  inMatchRef.current = inMatch;
  const show = (a: Achievement, t: Tier) => {
    audio.fanfare();
    setAch({ a, t });
    setTimeout(() => setAch(null), 3200);
  };
  // out of the match: release what was held back
  useEffect(() => {
    if (inMatch) return;
    queue.current.splice(0).forEach((q, i) => setTimeout(() => push(q.text), i * 900));
    achQ.current.splice(0).forEach((q, i) => setTimeout(() => show(q.a, q.t), 600 + i * 3400));
  }, [inMatch]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div className="on-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="on-toast">
            <b>ONLINE</b> {t.text}
          </div>
        ))}
      </div>
      {ach && (
        <div className="on-achv" role="status">
          <span className={`medal ${ach.t}`}>{ach.t === 'gold' ? '🥇' : ach.t === 'silver' ? '🥈' : '🥉'}</span>
          <div>
            <small style={{ color: '#f2c94c', fontWeight: 900, letterSpacing: '0.12em', fontSize: 10 }}>ACHIEVEMENT · {ach.t.toUpperCase()}</small>
            <div style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic', fontWeight: 900, fontSize: 20, textTransform: 'uppercase' }}>{ach.a.name}</div>
            <small style={{ color: '#cfd6e3' }}>{ach.a.desc}</small>
          </div>
        </div>
      )}
    </>
  );
}
