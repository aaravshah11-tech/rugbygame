import { useEffect, useRef } from 'react';
import { claimPass, claimSeason, nextTier, PASS_LEVELS, PASS_XP, passLevel, passReward, seasonEnds, seasonRewards, tierOf, TIERS, useRank } from '../rank';
import { RankEmblem } from './RankEmblem';

/** Ranks, this season, end-of-season rewards and the free 30-level season pass. */
export function SeasonPage() {
  const r = useRank();
  const t = tierOf(r.rp);
  const n = nextTier(r.rp);
  const lv = passLevel(r.xp);
  const days = Math.max(0, Math.ceil((seasonEnds(r.season).getTime() - Date.now()) / 864e5));
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // start the track at the next level to claim
    const el = track.current?.querySelector('.ow-pl.next') as HTMLElement | null;
    el?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, []);
  const frac = n ? (r.rp - t.at) / (n.at - t.at) : 1;
  return (
    <div className="ow-season">
      {r.pending.map((p) => {
        const rw = seasonRewards(p.tier);
        return (
          <div key={p.season} className="ow-panel ow-claim">
            <RankEmblem tier={p.tier} size={44} />
            <div className="grow">
              <b>Season {p.season} finished: {p.tier}</b>
              <small>
                {rw.coins.toLocaleString()} coins · {rw.label}
              </small>
            </div>
            <button className="ow-btn primary" onClick={() => claimSeason(p.season)}>
              Claim
            </button>
          </div>
        );
      })}
      <div className="ow-panel ow-rankcard">
        <RankEmblem tier={t.id} size={88} />
        <div className="grow">
          <small className="ow-label">Season {r.season} · ends in {days} day{days === 1 ? '' : 's'}</small>
          <h2 className="ow-h">{t.id}</h2>
          <div className="ow-bar">
            <i style={{ width: `${Math.round(frac * 100)}%` }} />
          </div>
          <small className="ow-mono">
            {r.rp} RP{n ? ` · ${n.at - r.rp} to ${n.id}` : ' · top tier'}
          </small>
        </div>
        <div className="ow-ladder">
          {TIERS.map((x) => (
            <span key={x.id} className={x.at <= r.rp ? 'got' : ''} title={`${x.id} · ${x.at} RP`}>
              <RankEmblem tier={x.id} size={22} still />
            </span>
          ))}
        </div>
      </div>
      <div className="ow-panel">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <b className="ow-h sm">Season pass</b>
          <small className="ow-mono">
            Level {lv}/{PASS_LEVELS} · {r.xp % PASS_XP}/{PASS_XP} XP
          </small>
        </div>
        <small className="ow-muted">Free for everyone. Earn XP from every live match, challenge and league game.</small>
        <div className="ow-track" ref={track}>
          {Array.from({ length: PASS_LEVELS }, (_, i) => i + 1).map((L) => {
            const got = L <= lv;
            const claimed = r.claimed.includes(L);
            const rw = passReward(L);
            return (
              <div key={L} className={`ow-pl ${got ? 'got' : ''} ${claimed ? 'claimed' : ''} ${got && !claimed ? 'next' : ''} ${L % 5 === 0 ? 'big' : ''}`}>
                <span className="ow-pl-n">{L}</span>
                <span className="ow-pl-r">{rw.label}</span>
                {got && !claimed ? (
                  <button className="ow-btn primary sm" onClick={() => claimPass(L)}>
                    Claim
                  </button>
                ) : (
                  <span className="ow-pl-s">{claimed ? '✓' : '·'}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="ow-panel">
        <b className="ow-h sm">How rank points work</b>
        <div className="ow-rules">
          <span>
            Live win <b>+40</b> · draw <b>+15</b> · loss <b>−20</b>
          </span>
          <span>
            Challenge beaten <b>+15</b> · not beaten <b>−5</b>
          </span>
          <span>
            League win <b>+20</b> · draw <b>+8</b> · loss <b>−8</b> · weekly title <b>+60</b>
          </span>
          <span>Seasons last 4 weeks. Your tier earns its rewards, then RP resets.</span>
        </div>
      </div>
    </div>
  );
}
