import { brandName } from '../../brand';
import { useEffect, useState } from 'react';
import type { Go } from '../../App';
import { audio } from '../../util/audio';
import { getChallenge, myChallenges, nameOf, profileOf, useOnline, type Challenge } from '../api';
import { challengeLabel, clearPending, clearRematch, newSeed, pending, playChallenge, playOwn, rematchTo, scoreUnit, sendChallenge, setPending, shareLink, type ChallengeSpec } from '../challenges';
import { MiniBadge } from '../Hub';
import { MOMENTS } from '../../ut/modes';
import { VsCard } from '../VsCard';

const KICK_LEVELS: { level: string; wind: number; spots: [number, number][] }[] = [
  { level: 'Medium', wind: 10, spots: [[30, 0], [29, 14], [28, -16], [26, 8], [25, -20], [24, 18]] },
  { level: 'Hard', wind: 16, spots: [[26, -24], [25, 26], [22, 0], [22, -30], [20, 30], [18, -12], [18, 14]] },
];

/** Beat-my-score challenges: send, accept from a link, results side by side, rematch, history. */
export function ChallengesTab({ go, open }: { go: Go; open?: string }) {
  const o = useOnline();
  const [list, setList] = useState<Challenge[] | null>(null);
  const [linked, setLinked] = useState<Challenge | null>(null);
  const [send, setSend] = useState(pending);
  const [msg, setMsg] = useState('');
  const reload = () => myChallenges().then(setList, (e) => setMsg((e as Error).message));
  useEffect(() => {
    void reload();
    if (open) getChallenge(open).then((c) => c && setLinked(c), (e) => setMsg((e as Error).message));
  }, [open, o.notifications.length]);
  const me = o.me!.id;
  const incoming = (list ?? []).filter((c) => c.to_id === me && c.to_score === null);
  const done = (list ?? []).filter((c) => c.to_score !== null);
  // wins / losses against each friend
  const record = new Map<string, { w: number; l: number; d: number }>();
  for (const c of done) {
    const other = c.from_id === me ? c.to_id! : c.from_id;
    const mine = c.from_id === me ? c.from_score : c.to_score!;
    const theirs = c.from_id === me ? c.to_score! : c.from_score;
    const r = record.get(other) ?? { w: 0, l: 0, d: 0 };
    if (mine > theirs) r.w++;
    else if (mine < theirs) r.l++;
    else r.d++;
    record.set(other, r);
  }

  const sendTo = async (to: string | null) => {
    if (!send) return;
    if (send.score < 0) {
      // rematch / new challenge: play it yourself first, then it's sent
      playOwn(go, send.spec, to, send.parent, (r) => {
        if (r && !to) void shareLink(r.link, `Beat my score on ${brandName()}! ${challengeLabel(send.spec)}`);
      });
      clearPending();
      clearRematch();
      return;
    }
    try {
      const r = await sendChallenge(send.spec, send.score, to, send.parent);
      if (!to) {
        const how = await shareLink(r.link, `I scored ${send.score} on ${brandName()} (${challengeLabel(send.spec)}). Beat that!`);
        setMsg(how === 'copied' ? 'Link copied: paste it in your group chat' : how === 'shared' ? 'Shared!' : r.link);
      } else setMsg(`Challenge sent to ${nameOf(to)}`);
      audio.coin();
      clearPending();
      setSend(null);
      void reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const newChallenge = (spec: ChallengeSpec) => {
    setPending({ spec, score: -1, parent: null });
    setSend({ spec, score: -1, parent: null });
  };

  return (
    <>
      {msg && <p className="ut-chip good" style={{ marginBottom: 8 }}>{msg}</p>}
      {linked && linked.from_id !== me && linked.to_score === null && (
        <div className="ut-panel" style={{ marginBottom: 10, borderColor: 'var(--neon)' }}>
          <b>{linked.from_name} challenged you</b>
          <div className="ut-muted">
            {challengeLabel({ kind: linked.kind, config: linked.config })}: beat {linked.from_score} {scoreUnit(linked.kind)}. Same {linked.kind === 'kick' ? 'kicks and wind' : 'scenario'} as them.
          </div>
          <button className="ut-btn primary" style={{ marginTop: 6 }} onClick={() => playChallenge(go, linked, { name: 'online', tab: 'challenges' })}>
            Play it
          </button>
        </div>
      )}
      {send && (
        <div className="ut-panel" style={{ marginBottom: 10 }}>
          <b>{send.score >= 0 ? `Send: ${challengeLabel(send.spec)}, your score ${send.score}` : `New challenge: ${challengeLabel(send.spec)}`}</b>
          <div className="ut-muted">{send.score >= 0 ? 'Pick a friend, or share a link to your group chat.' : 'You play it first; your score is what they have to beat.'}</div>
          <div className="ut-row" style={{ gap: 6, marginTop: 6 }}>
            {(rematchTo ? o.friends.filter((f) => f.id === rematchTo) : o.friends).map((f) => (
              <button key={f.id} className="ut-btn small" onClick={() => void sendTo(f.id)}>
                <MiniBadge p={f} size={16} /> {f.username}
              </button>
            ))}
            {!rematchTo && (
              <button className="ut-btn small gold" onClick={() => void sendTo(null)}>
                Share a link
              </button>
            )}
            <button className="ut-btn small" onClick={() => (clearPending(), clearRematch(), setSend(null))}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {!send && (
        <div className="ut-row" style={{ gap: 6, marginBottom: 8 }}>
          <span className="ut-muted">New challenge:</span>
          {KICK_LEVELS.map((k) => (
            <button key={k.level} className="ut-btn small" onClick={() => newChallenge({ kind: 'kick', seed: newSeed(), config: { level: k.level, wind: k.wind, spots: k.spots } })}>
              Kicking {k.level}
            </button>
          ))}
          <button className="ut-btn small" onClick={() => newChallenge({ kind: 'moment', seed: newSeed(), config: { moment: MOMENTS[1].id, difficulty: 'medium' } })}>
            Moment: {MOMENTS[1].name}
          </button>
          <button className="ut-btn small" onClick={() => newChallenge({ kind: 'drill', seed: newSeed(), config: { drill: 'tackling' } })}>
            Tackling drill
          </button>
          <button className="ut-btn small" onClick={() => newChallenge({ kind: 'sevens', seed: newSeed(), config: { minutes: 3 } })}>
            Sevens
          </button>
          <button className="ut-btn small" onClick={() => newChallenge({ kind: 'sevens', seed: newSeed(), config: { blitz: true } })}>
            ⚡ Blitz 90s
          </button>
        </div>
      )}
      <h3 className="ut-h">
        Waiting for you <small>{incoming.length}</small>
      </h3>
      <div className="ut-list">
        {incoming.length === 0 && <p className="ut-muted">No challenges waiting.</p>}
        {incoming.map((c) => (
          <div key={c.id} className="ut-item">
            {profileOf(c.from_id) && <MiniBadge p={profileOf(c.from_id)!} size={28} />}
            <div className="grow">
              <b>{nameOf(c.from_id)}</b> <span className="ut-muted">{challengeLabel({ kind: c.kind, config: c.config })}</span>
              <div className="ut-muted">Beat {c.from_score} {scoreUnit(c.kind)}</div>
            </div>
            <button className="ut-btn small primary" onClick={() => playChallenge(go, c, { name: 'online', tab: 'challenges' })}>
              Play
            </button>
          </div>
        ))}
      </div>
      <h3 className="ut-h">Record against friends</h3>
      <div className="ut-row" style={{ gap: 6 }}>
        {[...record.entries()].map(([id, r]) => (
          <span key={id} className="ut-chip">
            {nameOf(id)}: {r.w}W {r.d}D {r.l}L
          </span>
        ))}
        {record.size === 0 && <span className="ut-muted">Play a challenge to start a record.</span>}
      </div>
      <h3 className="ut-h">Results</h3>
      <div className="ut-list">
        {done.slice(0, 12).map((c) => {
          const iSent = c.from_id === me;
          return (
            <div key={c.id} className="ut-item">
              <div className="grow">
                <b>{challengeLabel({ kind: c.kind, config: c.config })}</b>
                <VsCard me={iSent ? c.from_score : c.to_score!} them={iSent ? c.to_score! : c.from_score} meName="You" themName={nameOf(iSent ? c.to_id : c.from_id)} unit={scoreUnit(c.kind)} />
              </div>
              <button
                className="ut-btn small"
                onClick={() => {
                  setPending({ spec: { kind: c.kind, seed: newSeed(), config: c.config as ChallengeSpec['config'] }, score: -1, parent: c.id });
                  setSend(pending);
                }}
              >
                Rematch
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
