import { useEffect, useState } from 'react';
import { getLadder, ladderTable, monthName, type LadderRow } from '../ladder';

/** Monthly friends ladder: points from Rumble, Blitz and live matches. */
export function LadderPage() {
  const [rows, setRows] = useState<LadderRow[] | null>(null);
  useEffect(() => {
    void ladderTable().then(setRows);
  }, []);
  const st = getLadder();
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const days = Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 864e5));
  return (
    <div className="ow-season">
      <div className="ow-panel">
        <small className="ow-label">
          {monthName(st.month)} · ends in {days} day{days === 1 ? '' : 's'}
        </small>
        <h2 className="ow-h">Friends ladder</h2>
        <small className="ow-muted">Rumble win 30 · Blitz win 20 · live win 40 (5–15 for playing). 1st wins the Champion Gold kit, banner, card frame and the "Champion of {monthName(st.month)}" title; top 3 get coins.</small>
      </div>
      <div className="ow-panel">
        {!rows && <p className="ow-muted">Loading…</p>}
        {rows?.map((r, i) => (
          <div key={r.id} className={`ow-ladder-row ${r.me ? 'me' : ''}`}>
            <b className="ow-mono">{i + 1}</b>
            <span className="grow">
              {i === 0 ? '🏆 ' : ''}
              {r.name}
            </span>
            <span className="ow-mono">{r.pts} pts</span>
          </div>
        ))}
      </div>
      {st.titles.length > 0 && (
        <div className="ow-panel">
          <b className="ow-h sm">Your titles</b>
          <div className="ow-rules">
            {st.titles.map((t) => (
              <span key={t}>🏆 {t}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
