import { useEffect, useState } from 'react';
import type { Go } from '../../App';
import { CLUBS, NATIONS, nationById } from '../../data/nations';
import type { Difficulty } from '../../state/types';
import { getProfile, update } from '../../state/store';
import { buildMatch, nationTeam } from '../../state/teams';
import { TeamLogo } from '../../ui/logos';
import { hashString, makeRng } from '../../util/rng';
import { audio } from '../../util/audio';
import { updateUT } from '../../ut/store';
import { addRp } from '../rank';
import { claimLeagueReward, joinLeague, leagueHistory, leagueTable, nameOf, ordinal, profileOf, submitLeagueResult, useOnline, weekKey, type LeagueEntry } from '../api';
import { bump } from '../achievements';
import { reportMatch } from '../hooks';
import { MiniBadge } from '../Hub';

/** Rewards for the weekly league (coins, a pack into Ultimate Team), by finishing position. */
export const LEAGUE_REWARDS = [
  { rank: 1, coins: 25_000, pack: 'jumbo', badge: '🥇' },
  { rank: 2, coins: 15_000, pack: 'premium', badge: '🥈' },
  { rank: 3, coins: 8_000, pack: 'gold', badge: '🥉' },
];
const ENTRY_REWARD = { coins: 2_000 };

/** This week's 5 fixtures: the same teams, venue and difficulty for everyone (seeded by week). */
export function weekFixtures(week = weekKey()) {
  const rng = makeRng(hashString('league-' + week));
  const teams = [...NATIONS.map((n) => n.id), ...CLUBS.map((c) => c.id)];
  const pick = () => teams.splice(rng.int(0, teams.length - 1), 1)[0];
  const you = pick();
  const diffs: Difficulty[] = ['medium', 'medium', 'hard', 'hard', 'elite'];
  return {
    team: you,
    fixtures: diffs.map((difficulty, i) => ({ i, opp: pick(), home: i % 2 === 0, difficulty, seed: rng.int(1, 2 ** 30) })),
  };
}

/** Weekly Friends League: opt in, play 5 fixtures, live table, rewards on Sunday night, history. */
export function LeagueTab({ go }: { go: Go }) {
  const o = useOnline();
  const [table, setTable] = useState<LeagueEntry[] | null>(null);
  const [hist, setHist] = useState<Awaited<ReturnType<typeof leagueHistory>>>([]);
  const [msg, setMsg] = useState('');
  const wk = weekKey();
  const fx = weekFixtures(wk);
  const me = o.me!.id;
  const reload = () => {
    leagueTable(wk).then(setTable, (e) => setMsg((e as Error).message));
    leagueHistory().then(setHist, () => {});
  };
  useEffect(reload, [o.notifications.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = table?.find((e) => e.user_id === me);
  const daysLeft = 7 - ((new Date().getUTCDay() + 6) % 7);

  const play = (f: (typeof fx.fixtures)[number]) => {
    const p = getProfile();
    const user = nationTeam(fx.team);
    const cpu = nationTeam(f.opp);
    const cfg = { ...buildMatch(user, cpu, f.home, p), difficulty: f.difficulty, seed: f.seed, competition: 'league' as const, importance: 0.9 };
    go({
      name: 'match',
      cfg,
      back: { name: 'online', tab: 'league' },
      onFinish: (r) => {
        reportMatch({ us: r.userScore, them: r.cpuScore, tries: r.userTries, tackles: r.user.tackles, conversions: r.user.conversions, dropGoals: r.user.dropGoals, penalties: r.user.penalties });
        void submitLeagueResult(f.i, r.userScore, r.cpuScore, r.userTries).catch(() => {});
        addRp(r.userScore > r.cpuScore ? 20 : r.userScore === r.cpuScore ? 8 : -8, 'Friends League');
        const pts = (r.userScore > r.cpuScore ? 4 : r.userScore === r.cpuScore ? 2 : 0) + (r.userTries >= 4 ? 1 : 0) + (r.userScore < r.cpuScore && r.cpuScore - r.userScore <= 7 ? 1 : 0);
        return { title: r.userScore > r.cpuScore ? 'League win!' : r.userScore === r.cpuScore ? 'League draw' : 'League defeat', lines: [`+${pts} league points`, `${r.userTries} tries`], coins: 0 };
      },
    });
  };

  // finished weeks: claim rewards
  const unclaimed = hist.filter((h) => h.user_id === me && !h.claimed);
  const claim = async (week: string, rank: number) => {
    try {
      await claimLeagueReward(week);
      const rw = LEAGUE_REWARDS.find((x) => x.rank === rank);
      if (rank <= 3) addRp(rank === 1 ? 60 : rank === 2 ? 30 : 15, `League week ${week}`);
      const coins = rw?.coins ?? ENTRY_REWARD.coins;
      update((p) => (p.coins += coins));
      if (rw) {
        updateUT((s) => void (s.started && s.packs.push(rw.pack)));
        bump('leagueTop3');
        if (rank === 1) bump('leagueWins');
      }
      audio.coin();
      setMsg(`Claimed ${coins.toLocaleString()} coins${rw ? ` and a pack (in Ultimate Team)` : ''}`);
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const winners = [...new Set(hist.map((h) => h.week))].slice(0, 8).map((w) => ({ week: w, top: hist.filter((h) => h.week === w && h.rank === 1) }));

  return (
    <>
      {msg && <p className="ut-chip good">{msg}</p>}
      {unclaimed.map((u) => (
        <div key={u.week} className="ut-panel" style={{ marginBottom: 8, borderColor: '#f2c94c' }}>
          <b>Week of {u.week}: you finished {ordinal(u.rank)} with {u.points} pts</b>
          <button className="ut-btn small gold" style={{ marginLeft: 10 }} onClick={() => void claim(u.week, u.rank)}>
            Claim rewards
          </button>
        </div>
      ))}
      <div className="ut-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <div>
          <b>Week of {wk}</b> <span className="ut-muted">· ends Sunday night ({daysLeft} day{daysLeft === 1 ? '' : 's'} left) · you play as</span>{' '}
          <span className="ut-chip">
            <TeamLogo id={fx.team} size={16} /> {nationById(fx.team).name}
          </span>
        </div>
        {!mine && (
          <button
            className="ut-btn primary"
            onClick={async () => {
              try {
                await joinLeague();
                reload();
              } catch (e) {
                setMsg((e as Error).message);
              }
            }}
          >
            Join this week
          </button>
        )}
      </div>
      <p className="ut-muted" style={{ margin: '0 0 8px', fontSize: 12 }}>Everyone plays the same 5 fixtures. 4 pts a win, 2 a draw, +1 for 4+ tries, +1 for losing by 7 or less. One go at each. Top 3 win coins and a pack; the winner gets a trophy on their profile.</p>
      <div className="ut-list">
        {fx.fixtures.map((f) => {
          const res = mine?.results[String(f.i)];
          return (
            <div key={f.i} className={`ut-item ${res ? 'done' : ''}`}>
              <b style={{ width: 22 }}>{f.i + 1}</b>
              <TeamLogo id={f.opp} size={26} />
              <div className="grow">
                <b>{f.home ? 'v' : '@'} {nationById(f.opp).name}</b> <span className="ut-muted">· {f.difficulty}</span>
              </div>
              {res ? (
                <span className="ut-chip good">
                  {res.us}-{res.them} · {res.pts} pts
                </span>
              ) : (
                <button className="ut-btn small primary" disabled={!mine} onClick={() => play(f)}>
                  Play
                </button>
              )}
            </div>
          );
        })}
      </div>
      <h3 className="ut-h">Table</h3>
      <table className="on-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th>P</th>
            <th>Tries</th>
            <th>Pts</th>
          </tr>
        </thead>
        <tbody>
          {(table ?? []).map((e, i) => (
            <tr key={e.user_id} className={e.user_id === me ? 'me' : ''}>
              <td className="num">{i + 1}</td>
              <td>
                <span className="on-who">
                  {profileOf(e.user_id) && <MiniBadge p={profileOf(e.user_id)!} size={20} />}
                  {nameOf(e.user_id)} {LEAGUE_REWARDS[i] && e.played > 0 ? LEAGUE_REWARDS[i].badge : ''}
                </span>
              </td>
              <td>{e.played}/5</td>
              <td>{e.tries}</td>
              <td className="num">{e.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {table?.length === 0 && <p className="ut-muted">Nobody has joined yet this week.</p>}
      <h3 className="ut-h">Past winners</h3>
      <div className="ut-list">
        {winners.length === 0 && <p className="ut-muted">The first league finishes on Sunday night.</p>}
        {winners.map((w) => (
          <div key={w.week} className="ut-item">
            <span className="grow">Week of {w.week}</span>
            <b>🏆 {w.top.map((t) => nameOf(t.user_id)).join(', ') || '–'}</b>
          </div>
        ))}
      </div>
    </>
  );
}
