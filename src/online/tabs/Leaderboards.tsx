import { useEffect, useMemo, useState } from 'react';
import { friendStats, nameOf, profileOf, useOnline, weekKey, type Stats } from '../api';
import { MiniBadge } from '../Hub';

type Board = { id: string; label: string; weekly?: keyof Stats; value: keyof Stats; lowWins?: boolean; fmt?: (v: number) => string };
const BOARDS: Board[] = [
  { id: 'tries', label: 'Tries', value: 'tries', weekly: 'week_tries' },
  { id: 'wins', label: 'Wins', value: 'wins', weekly: 'week_wins' },
  { id: 'streak', label: 'Win streak', value: 'best_streak', weekly: 'streak' },
  { id: 'kick', label: 'Kicking best', value: 'kick_best' },
  { id: 'ut', label: 'UT rating', value: 'ut_rating' },
  { id: 'rivals', label: 'Rivals division', value: 'rivals_div', lowWins: true, fmt: (v) => `Div ${v}` },
];

// movement arrows: ranks this week vs last week, remembered on this phone
const KEY = 'tl-lb-ranks';
type Snap = { week: string; now: Record<string, Record<string, number>>; prev: Record<string, Record<string, number>> };
function loadSnap(): Snap {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as Snap;
    if (s.week !== weekKey()) return { week: weekKey(), now: {}, prev: s.now ?? {} };
    return s;
  } catch {
    return { week: weekKey(), now: {}, prev: {} };
  }
}

/** Friends-only leaderboards: weekly and all-time, your row highlighted, arrows for movement. */
export function Leaderboards({ onProfile }: { onProfile: (id: string) => void }) {
  const o = useOnline();
  const [rows, setRows] = useState<Stats[] | null>(null);
  const [err, setErr] = useState('');
  const [board, setBoard] = useState<Board>(BOARDS[0]);
  const [weekly, setWeekly] = useState(false);
  useEffect(() => {
    const load = () => friendStats().then(setRows, (e) => setErr((e as Error).message));
    void load();
    // keep it fresh while it's open
    const t = setInterval(load, 15000);
    const vis = () => !document.hidden && void load();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [o.friends.length, o.notifications.length]);
  const key = weekly && board.weekly ? board.weekly : board.value;
  const wk = weekKey();
  const sorted = useMemo(() => {
    if (!rows) return [];
    const val = (s: Stats) => {
      // weekly counters only count if they're from this week
      if (weekly && board.weekly && s.week !== wk) return 0;
      return Number(s[key]);
    };
    return [...rows].map((s) => ({ s, v: val(s) })).sort((a, b) => (board.lowWins ? a.v - b.v : b.v - a.v));
  }, [rows, key, weekly, board, wk]);
  const snapKey = `${board.id}:${weekly && board.weekly ? 'w' : 'a'}`;
  const snap = useMemo(loadSnap, [rows]);
  useEffect(() => {
    if (!sorted.length) return;
    const s = loadSnap();
    s.now[snapKey] = Object.fromEntries(sorted.map((r, i) => [r.s.user_id, i + 1]));
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* private mode */
    }
  }, [sorted, snapKey]);
  if (err) return <p className="on-err">{err}</p>;
  if (!rows) return <p className="ut-muted">Loading…</p>;
  return (
    <>
      <div className="ut-row" style={{ marginBottom: 8, gap: 6 }}>
        {BOARDS.map((b) => (
          <button key={b.id} className={`ut-btn small ${b.id === board.id ? 'primary' : ''}`} onClick={() => setBoard(b)}>
            {b.label}
          </button>
        ))}
        <span className="grow" style={{ flex: 1 }} />
        <button className={`ut-btn small ${!weekly ? 'gold' : ''}`} onClick={() => setWeekly(false)}>
          All-time
        </button>
        <button className={`ut-btn small ${weekly ? 'gold' : ''}`} disabled={!board.weekly} onClick={() => setWeekly(true)}>
          This week
        </button>
      </div>
      {rows.length < 2 && <p className="ut-muted">Add friends to fill your leaderboards. Results upload by themselves after each match.</p>}
      <table className="on-table">
        <thead>
          <tr>
            <th>#</th>
            <th />
            <th>Player</th>
            <th>{board.label}</th>
            <th>Matches</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(({ s, v }, i) => {
            const prev = snap.prev[snapKey]?.[s.user_id];
            const mv = prev ? prev - (i + 1) : 0;
            const p = profileOf(s.user_id);
            return (
              <tr key={s.user_id} className={s.user_id === o.me?.id ? 'me' : ''} onClick={() => onProfile(s.user_id)} style={{ cursor: 'pointer' }}>
                <td className="num">{i + 1}</td>
                <td className={mv > 0 ? 'on-up' : mv < 0 ? 'on-down' : 'on-same'} aria-label={mv > 0 ? 'up' : mv < 0 ? 'down' : 'no change'}>
                  {mv > 0 ? `▲${mv}` : mv < 0 ? `▼${-mv}` : '–'}
                </td>
                <td>
                  <span className="on-who">
                    {p && <MiniBadge p={p} size={22} />}
                    {nameOf(s.user_id)}
                  </span>
                </td>
                <td className="num">{board.fmt ? board.fmt(v) : v}</td>
                <td className="ut-muted">{weekly ? (s.week === wk ? s.week_matches : 0) : s.matches}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="ut-muted" style={{ fontSize: 11, marginTop: 8 }}>Friends only. Scores are checked by the server, so silly numbers are rejected. Arrows show movement since last week.</p>
    </>
  );
}
