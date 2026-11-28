import { useEffect, useState } from 'react';
import type { MatchStats } from '../../game/types';
import { nextTier, tierOf, type Tier } from '../rank';
import { RankEmblem } from './RankEmblem';

/** After a live match: rank points bar filling (or draining), MVP, and the two teams side by side. */
export function PostMatch({ rp, match, me, opp }: { rp: { before: number; after: number; tierBefore: Tier; tierAfter: Tier }; match: MatchStats | null; me: string; opp: string }) {
  const [v, setV] = useState(rp.before);
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0 - 400) / 1100);
      if (k > 0) setV(Math.round(rp.before + (rp.after - rp.before) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [rp.before, rp.after]);
  const t = tierOf(v);
  const n = nextTier(v);
  const frac = n ? (v - t.at) / (n.at - t.at) : 1;
  const d = rp.after - rp.before;
  const rows: [string, number, number, string?][] = match
    ? [
        ['Possession', match.possession[0], match.possession[1], '%'],
        ['Territory', match.territory[0], match.territory[1], '%'],
        ['Tackles', match.tackles[0], match.tackles[1]],
        ['Metres', match.metres[0], match.metres[1]],
        ['Line breaks', match.lineBreaks[0], match.lineBreaks[1]],
      ]
    : [];
  return (
    <div className="ow-post">
      <div className="ow-post-rank">
        <RankEmblem tier={t.id} size={46} />
        <div className="grow">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <b>{t.id}</b>
            <span className={`ow-delta ${d >= 0 ? 'up' : 'down'}`}>
              {d >= 0 ? '+' : ''}
              {d} RP
            </span>
          </div>
          <div className={`ow-bar ${d < 0 ? 'drain' : ''}`}>
            <i style={{ width: `${Math.round(frac * 100)}%` }} />
          </div>
          <small className="ow-mono">
            {v} RP{rp.tierAfter !== rp.tierBefore ? ` · ${rp.after > rp.before ? 'promoted to' : 'down to'} ${rp.tierAfter}` : ''}
          </small>
        </div>
      </div>
      {match?.potm && (
        <div className="ow-mvp">
          <small className="ow-label">MVP</small>
          <b>{match.potm.name}</b>
          <small>{match.potm.line}</small>
        </div>
      )}
      {rows.length > 0 && (
        <div className="ow-compare">
          <div className="ow-cmp-head">
            <b>{me}</b>
            <b>{opp}</b>
          </div>
          {rows.map(([k, a, b, u]) => {
            const tot = a + b || 1;
            return (
              <div key={k} className="ow-cmp-row">
                <span className="ow-mono">
                  {Math.round(a)}
                  {u}
                </span>
                <div className="ow-cmp-bar">
                  <i className="a" style={{ width: `${(a / tot) * 100}%` }} />
                  <i className="b" style={{ width: `${(b / tot) * 100}%` }} />
                  <small>{k}</small>
                </div>
                <span className="ow-mono">
                  {Math.round(b)}
                  {u}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
