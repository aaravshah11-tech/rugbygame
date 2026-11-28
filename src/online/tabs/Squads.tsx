import { useEffect, useState } from 'react';
import type { Go } from '../../App';
import { getProfile } from '../../state/store';
import { buildMatch } from '../../state/teams';
import { audio } from '../../util/audio';
import { UTCard } from '../../ut/Card';
import { view } from '../../ut/pool';
import { cardsTeam, chemistry, squadViews, teamRating, utTeam } from '../../ut/squad';
import { getUT, newCard, useUT } from '../../ut/store';
import { friendSquad, submitBests, recordSquadMatch, squadMatches, uploadSquad, useOnline, nameOf, type SquadRow } from '../api';
import { bump } from '../achievements';
import { reportMatch } from '../hooks';
import { MiniBadge } from '../Hub';

/** Send your current Ultimate Team XV + bench to the server (friends can then play it). */
export async function syncMySquad() {
  const s = getUT();
  if (!s.started) return;
  const { xv, bench } = squadViews(s);
  if (xv.some((v) => !v)) return;
  const rating = teamRating(xv, bench);
  await uploadSquad({
    club: { name: s.club.name, short: s.club.short, badge: s.club.badge, kit: s.club.kit, stadium: s.club.stadium },
    cards: [...xv, ...bench].filter(Boolean).map((v) => ({ base: v!.card.base, special: v!.card.special, pos: v!.card.pos })),
    rating,
    chem: chemistry(xv).total,
  });
  // leaderboards: UT rating and Rivals division
  await submitBests(null, rating, s.rivals.division);
}

/** Play your friends' actual Ultimate Team squads (AI controlled); results go to both of you. */
export function SquadsTab({ go }: { go: Go }) {
  const o = useOnline();
  const ut = useUT();
  const [rows, setRows] = useState<Record<string, SquadRow | null>>({});
  const [h2h, setH2h] = useState<Awaited<ReturnType<typeof squadMatches>>>([]);
  const [msg, setMsg] = useState('');
  const [peek, setPeek] = useState<SquadRow | null>(null);
  const me = o.me!.id;
  useEffect(() => {
    void syncMySquad().catch(() => {});
    void Promise.all(o.friends.map(async (f) => [f.id, await friendSquad(f.id).catch(() => null)] as const)).then((r) => setRows(Object.fromEntries(r)));
    squadMatches().then(setH2h, () => {});
  }, [o.friends.length, o.notifications.length]);
  const record = (fid: string) => {
    const r = { w: 0, d: 0, l: 0 };
    for (const m of h2h) {
      let d: number | null = null;
      if (m.player_id === me && m.owner_id === fid) d = m.player_score - m.owner_score;
      if (m.player_id === fid && m.owner_id === me) d = m.owner_score - m.player_score;
      if (d === null) continue;
      if (d > 0) r.w++;
      else if (d < 0) r.l++;
      else r.d++;
    }
    return r;
  };
  const play = (fid: string, row: SquadRow) => {
    const mine = utTeam(getUT());
    if (!mine) return setMsg('Fill every shirt in your Ultimate Team squad first.');
    const views = row.cards.map((c) => view(newCard(c.base, { special: c.special as never, pos: c.pos })));
    const kit = { primary: row.club.kit.primary, secondary: row.club.kit.secondary, accent: row.club.badge.c2, pattern: row.club.kit.pattern as never, shorts: row.club.kit.secondary, socks: row.club.kit.primary };
    const them = cardsTeam('FS' + fid.slice(0, 4).toUpperCase(), row.club.name, kit, views);
    const cfg = { ...buildMatch(mine, them, true, getProfile()), competition: 'club' as const, venue: getUT().club.stadium, importance: 0.85 };
    go({
      name: 'match',
      cfg,
      back: { name: 'online', tab: 'squads' },
      onFinish: (r) => {
        reportMatch({ us: r.userScore, them: r.cpuScore, tries: r.userTries, tackles: r.user.tackles, conversions: r.user.conversions, dropGoals: r.user.dropGoals, penalties: r.user.penalties });
        void recordSquadMatch(fid, r.userScore, r.cpuScore).catch(() => {});
        if (r.userScore > r.cpuScore) bump('squadWins');
        const name = nameOf(fid);
        return {
          title: r.userScore > r.cpuScore ? `You beat ${name}'s squad` : r.userScore < r.cpuScore ? `${name}'s squad won` : 'A draw',
          lines: [`${r.userScore}-${r.cpuScore} v ${row.club.name}`, `${name} has been told the result.`],
          coins: 0,
        };
      },
    });
  };
  const myRating = ut.started ? teamRating(squadViews(ut).xv, squadViews(ut).bench) : 0;
  return (
    <>
      {msg && <p className="on-err">{msg}</p>}
      <p className="ut-muted" style={{ marginTop: 0 }}>
        Your Ultimate Team squad {ut.started ? `(rating ${myRating}) is shared with your friends automatically` : 'is shared once you start Ultimate Team'}. Pick a friend to play their real squad: their cards, chemistry, ratings and kit, controlled by the AI.
      </p>
      <div className="ut-list">
        {o.friends.length === 0 && <p className="ut-muted">Add friends first.</p>}
        {o.friends.map((f) => {
          const row = rows[f.id];
          const r = record(f.id);
          return (
            <div key={f.id} className="ut-item">
              <MiniBadge p={f} size={30} />
              <div className="grow">
                <b>{f.username}</b> <span className="ut-muted">{row ? `${row.club.name} · rating ${row.rating} · chem ${row.chem}/45` : 'no squad shared yet'}</span>
                <div className="ut-muted">
                  Head to head: {r.w}W {r.d}D {r.l}L
                </div>
              </div>
              {row && (
                <>
                  <button className="ut-btn small" onClick={() => setPeek(row)}>
                    View
                  </button>
                  <button className="ut-btn small primary" onClick={() => (audio.click(), play(f.id, row))}>
                    Play
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {peek && (
        <div className="ut-sheet" onClick={() => setPeek(null)}>
          <div className="ut-panel" onClick={(e) => e.stopPropagation()}>
            <h2 className="ut-h" style={{ marginTop: 0 }}>
              {peek.club.name} <small>rating {peek.rating} · chem {peek.chem}/45</small>
            </h2>
            <div className="ut-grid" style={{ ['--cw' as string]: '74px' }}>
              {peek.cards.map((c, i) => (
                <UTCard key={i} card={newCard(c.base, { special: c.special as never, pos: c.pos })} size={74} />
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
