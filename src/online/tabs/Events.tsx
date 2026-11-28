import { useEffect, useState } from 'react';
import type { Go } from '../../App';
import { getProfile, update } from '../../state/store';
import { buildMatch } from '../../state/teams';
import { audio } from '../../util/audio';
import { aiSquad, aiTeam, utTeam } from '../../ut/squad';
import { getUT, updateUT } from '../../ut/store';
import { nationTeam } from '../../state/teams';
import { packName } from '../../ut/progress';
import { eventScores, nameOf, submitEventScore, useOnline } from '../api';
import { challengeConfig, challengeLabel, momentScore } from '../challenges';
import { bump } from '../achievements';
import { reportMatch } from '../hooks';
import { activeEvents, type EventDef, type EventReward } from '../events';

// progress in each event, on this phone
const KEY = 'tl-events';
type Prog = Record<string, { best?: number; round?: number; out?: boolean; claimed?: number[] }>;
const load = (): Prog => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Prog;
  } catch {
    return {};
  }
};
const save = (p: Prog) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode */
  }
};
const give = (r: EventReward) => {
  if (r.coins) update((p) => (p.coins += r.coins!));
  if (r.pack) updateUT((s) => void (s.started && s.packs.push(r.pack!)));
  audio.coin();
};
const rewardText = (r: EventReward) => [r.coins ? `${r.coins.toLocaleString()} coins` : '', r.pack ? packName(r.pack) : ''].filter(Boolean).join(' + ');

/** Daily challenge with a friends leaderboard, the weekend knockout, and promo events. */
export function EventsTab({ go }: { go: Go }) {
  const o = useOnline();
  const [prog, setProg] = useState<Prog>(load);
  const [boards, setBoards] = useState<Record<string, { user_id: string; score: number }[]>>({});
  const events = activeEvents();
  useEffect(() => {
    for (const e of events.filter((x) => x.spec)) eventScores(e.id).then((r) => setBoards((b) => ({ ...b, [e.id]: r })), () => {});
  }, [o.notifications.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const setP = (id: string, patch: Prog[string]) => {
    const next = { ...load(), [id]: { ...load()[id], ...patch } };
    save(next);
    setProg(next);
  };

  const playScenario = (e: EventDef) => {
    const cfg = challengeConfig(e.spec!);
    const done = (score: number) => {
      const best = Math.max(score, prog[e.id]?.best ?? 0);
      const first = prog[e.id]?.best === undefined;
      setP(e.id, { best });
      void submitEventScore(e.id, score).catch(() => {});
      bump('events');
      const won = e.kind === 'promo' ? score >= 100 : true;
      if (first && won && e.reward) give(e.reward);
      return { title: e.name, lines: [`Score ${score} · your best today ${best}`, first && won && e.reward ? `Reward: ${rewardText(e.reward)}` : ''].filter(Boolean), coins: 0 };
    };
    const back = { name: 'online' as const, tab: 'events' as const };
    if (e.spec!.kind === 'kick') go({ name: 'match', cfg, back, onDrillDone: (s) => done(s) });
    else go({ name: 'match', cfg, back, onFinish: (r) => done(momentScore(r.userScore, r.cpuScore, r.challenge === true)) });
  };

  const playRound = (e: EventDef) => {
    const p = prog[e.id] ?? {};
    const round = p.round ?? 0;
    const rd = e.rounds![round];
    const user = utTeam(getUT()) ?? nationTeam(getProfile().lastQuick?.home ?? 'ENG');
    const opp = aiSquad(`${e.id}-r${round}`, rd.oppOvr);
    const cfg = { ...buildMatch(user, aiTeam(opp), true, getProfile()), difficulty: (round >= 2 ? 'hard' : 'medium') as 'hard', importance: 0.85 + round * 0.05, timeOfDay: round === e.rounds!.length - 1 ? ('night' as const) : undefined };
    go({
      name: 'match',
      cfg,
      back: { name: 'online', tab: 'events' },
      onFinish: (r) => {
        reportMatch({ us: r.userScore, them: r.cpuScore, tries: r.userTries, tackles: r.user.tackles, conversions: r.user.conversions, dropGoals: r.user.dropGoals, penalties: r.user.penalties });
        bump('events');
        const won = r.userScore > r.cpuScore;
        if (won) {
          give(rd.reward);
          setP(e.id, { round: round + 1 });
          return { title: `${rd.name} won!`, lines: [`${r.userScore}-${r.cpuScore}`, `Reward: ${rewardText(rd.reward)}`, round + 1 < e.rounds!.length ? `Next: ${e.rounds![round + 1].name}` : 'You won the whole thing!'], coins: 0 };
        }
        setP(e.id, { out: true });
        return { title: `Out in the ${rd.name}`, lines: [`${r.userScore}-${r.cpuScore}`, 'Back next weekend.'], coins: 0 };
      },
    });
  };

  return (
    <div className="ut-list">
      {events.map((e) => {
        const p = prog[e.id] ?? {};
        const board = boards[e.id] ?? [];
        return (
          <div key={e.id} className="ut-panel" style={{ background: `linear-gradient(120deg, ${e.colors[0]}, ${e.colors[1]})` }}>
            <div className="ut-row" style={{ justifyContent: 'space-between' }}>
              <div>
                <small style={{ letterSpacing: '0.14em', fontWeight: 900, fontSize: 10, color: 'var(--neon)' }}>
                  {e.kind === 'daily' ? 'DAILY · ENDS MIDNIGHT' : e.kind === 'tournament' ? `WEEKEND · ${e.from} TO ${e.to}` : `LIMITED TIME · UNTIL ${e.to}`}
                </small>
                <h3 className="ut-h" style={{ margin: '2px 0' }}>{e.name}</h3>
                <div style={{ fontSize: 12, color: '#e8edf6' }}>{e.desc}</div>
                {e.spec && <div className="ut-muted">{challengeLabel(e.spec)}</div>}
              </div>
              {e.spec && (
                <button className="ut-btn primary" onClick={() => playScenario(e)}>
                  {p.best !== undefined ? `Play again (best ${p.best})` : 'Play'}
                </button>
              )}
              {e.rounds &&
                (p.out ? (
                  <span className="ut-chip bad">Knocked out</span>
                ) : (p.round ?? 0) >= e.rounds.length ? (
                  <span className="ut-chip good">Won!</span>
                ) : (
                  <button className="ut-btn primary" onClick={() => playRound(e)}>
                    Play {e.rounds[p.round ?? 0].name}
                  </button>
                ))}
            </div>
            {e.rounds && (
              <div className="ut-row" style={{ gap: 6, marginTop: 6 }}>
                {e.rounds.map((r, i) => (
                  <span key={r.name} className={`ut-chip ${(p.round ?? 0) > i ? 'good' : ''}`}>
                    {r.name}: {rewardText(r.reward)}
                  </span>
                ))}
              </div>
            )}
            {e.spec && board.length > 0 && (
              <div className="ut-row" style={{ gap: 6, marginTop: 6 }}>
                <span className="ut-muted">Friends today:</span>
                {board.slice(0, 6).map((b, i) => (
                  <span key={b.user_id} className="ut-chip">
                    {i + 1}. {nameOf(b.user_id)} {b.score}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
