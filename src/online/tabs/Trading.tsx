import { useEffect, useMemo, useState } from 'react';
import { update } from '../../state/store';
import { audio } from '../../util/audio';
import { UTCard } from '../../ut/Card';
import { cardPool, view, type OwnedCard } from '../../ut/pool';
import { getUT, newCard, removeCards, spend, updateUT, useUT } from '../../ut/store';
import { collectTrade, createTrade, myTrades, nameOf, respondTrade, useOnline, type Trade, type TradeCard } from '../api';
import { bump } from '../achievements';
import { MiniBadge } from '../Hub';

const toTrade = (c: OwnedCard): TradeCard => ({ base: c.base, special: c.special, pos: c.pos, untradeable: c.untradeable });
const fromTrade = (t: TradeCard): OwnedCard => newCard(t.base, { special: t.special as OwnedCard['special'], pos: t.pos });
/** cards you can offer: tradeable, not in your XV or bench */
const offerable = () => {
  const s = getUT();
  const squad = new Set([...s.xv, ...s.bench].filter(Boolean));
  return s.cards.filter((c) => !c.untradeable && !squad.has(c.uid));
};
/** find cards in your club matching a wanted list (one each) */
function findCards(want: TradeCard[]): OwnedCard[] | null {
  const pool = [...offerable()];
  const out: OwnedCard[] = [];
  for (const w of want) {
    const i = pool.findIndex((c) => c.base === w.base && (c.special ?? '') === (w.special ?? ''));
    if (i < 0) return null;
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

/**
 * Card trading with friends. Cards you offer leave your club straight away and are held by the
 * server until the trade finishes (accepted: you collect theirs; declined or cancelled: yours
 * come back), so no card can ever be in two places. Max 10 trades a day; reward cards can't trade.
 */
export function TradingTab() {
  const o = useOnline();
  const ut = useUT();
  const [trades, setTrades] = useState<Trade[] | null>(null);
  const [msg, setMsg] = useState('');
  const [making, setMaking] = useState<{ to: string; give: OwnedCard[]; want: TradeCard[]; coins: number; parent: string | null } | null>(null);
  const me = o.me!.id;
  const reload = () => myTrades().then(setTrades, (e) => setMsg((e as Error).message));
  useEffect(() => void reload(), [o.notifications.length]);

  // collect finished trades automatically (received cards, or your own back)
  useEffect(() => {
    if (!trades) return;
    for (const t of trades.filter((x) => x.from_id === me && x.status !== 'pending' && !x.from_collected)) {
      void collectTrade(t.id).then((r) => {
        if (!r) return;
        updateUT((s) => s.cards.push(...r.cards.map(fromTrade)));
        if (r.coins) update((p) => (p.coins += r.coins));
        if (t.status === 'accepted') {
          bump('trades');
          setMsg(`Trade with ${nameOf(t.to_id)} complete: ${r.cards.length} card${r.cards.length === 1 ? '' : 's'} added`);
          audio.coin();
        } else setMsg(`Trade ${t.status}: your cards are back`);
        void reload();
      });
    }
  }, [trades]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ut.started) return <p className="ut-muted">Start Ultimate Team to trade cards.</p>;
  const incoming = (trades ?? []).filter((t) => t.to_id === me && t.status === 'pending');
  const outgoing = (trades ?? []).filter((t) => t.from_id === me && t.status === 'pending');
  const history = (trades ?? []).filter((t) => t.status !== 'pending').slice(0, 15);
  const todays = (trades ?? []).filter((t) => t.from_id === me && Date.now() - new Date(t.created_at).getTime() < 86400000).length;

  const accept = async (t: Trade) => {
    const mine = findCards(t.want);
    if (!mine) return setMsg("You don't have the cards they asked for (or they're in your squad).");
    try {
      // hand the wanted cards over; theirs (and any coins) come to you straight away
      updateUT((s) => removeCards(s, new Set(mine.map((c) => c.uid))));
      await respondTrade(t.id, 'accept', mine.map(toTrade));
      updateUT((s) => s.cards.push(...t.give.map(fromTrade)));
      if (t.coins) update((p) => (p.coins += t.coins));
      bump('trades');
      audio.coin();
      setMsg(`Trade accepted: ${t.give.length} card${t.give.length === 1 ? '' : 's'}${t.coins ? ` and ${t.coins.toLocaleString()} coins` : ''} added`);
    } catch (e) {
      // put our cards back if the server said no
      updateUT((s) => s.cards.push(...mine));
      setMsg((e as Error).message);
    }
    void reload();
  };
  const send = async () => {
    if (!making) return;
    if (making.coins > 0 && !spend(making.coins)) return setMsg('Not enough coins');
    const give = making.give;
    updateUT((s) => removeCards(s, new Set(give.map((c) => c.uid))));
    try {
      await createTrade(making.to, give.map(toTrade), making.want, making.coins, making.parent);
      setMsg(`Offer sent to ${nameOf(making.to)}`);
      setMaking(null);
      audio.click();
    } catch (e) {
      updateUT((s) => s.cards.push(...give));
      if (making.coins) update((p) => (p.coins += making.coins));
      setMsg((e as Error).message);
    }
    void reload();
  };

  const tradeRow = (t: Trade, actions: React.ReactNode) => (
    <div key={t.id} className="ut-item" style={{ alignItems: 'flex-start' }}>
      <div className="grow">
        <b>{t.from_id === me ? `To ${nameOf(t.to_id)}` : `From ${nameOf(t.from_id)}`}</b> <span className="ut-muted">{t.parent ? '· counter offer' : ''} {t.status !== 'pending' ? `· ${t.status}` : ''}</span>
        <div className="ut-row" style={{ gap: 14, marginTop: 4, alignItems: 'flex-start' }}>
          <div>
            <small className="ut-muted">{t.from_id === me ? 'You give' : 'They give'}{t.coins ? ` + ${t.coins.toLocaleString()} coins` : ''}</small>
            <div className="ut-row" style={{ gap: 4 }}>
              {t.give.map((c, i) => (
                <UTCard key={i} card={fromTrade(c)} size={54} />
              ))}
            </div>
          </div>
          <div>
            <small className="ut-muted">{t.from_id === me ? 'You want' : 'They want'}</small>
            <div className="ut-row" style={{ gap: 4 }}>
              {t.want.map((c, i) => (
                <UTCard key={i} card={fromTrade(c)} size={54} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="ut-row" style={{ gap: 4 }}>
        {actions}
      </div>
    </div>
  );

  return (
    <>
      {msg && <p className="ut-chip good">{msg}</p>}
      {!making && (
        <div className="ut-row" style={{ gap: 6, marginBottom: 8 }}>
          <span className="ut-muted">New trade with:</span>
          {o.friends.map((f) => (
            <button key={f.id} className="ut-btn small" disabled={todays >= 10} onClick={() => setMaking({ to: f.id, give: [], want: [], coins: 0, parent: null })}>
              <MiniBadge p={f} size={16} /> {f.username}
            </button>
          ))}
          <span className="ut-muted">· {todays}/10 today</span>
        </div>
      )}
      {making && <TradeBuilder state={making} set={setMaking} onSend={() => void send()} />}
      <h3 className="ut-h">Offers for you <small>{incoming.length}</small></h3>
      <div className="ut-list">
        {incoming.length === 0 && <p className="ut-muted">No offers.</p>}
        {incoming.map((t) =>
          tradeRow(
            t,
            <>
              <button className="ut-btn small primary" onClick={() => void accept(t)}>
                Accept
              </button>
              <button
                className="ut-btn small"
                onClick={() => setMaking({ to: t.from_id, give: findCards(t.want) ?? [], want: t.give.map((c) => ({ base: c.base, special: c.special })), coins: 0, parent: t.id })}
              >
                Counter
              </button>
              <button className="ut-btn small danger" onClick={() => void respondTrade(t.id, 'decline').then(reload, (e) => setMsg((e as Error).message))}>
                Decline
              </button>
            </>,
          ),
        )}
      </div>
      <h3 className="ut-h">Your offers</h3>
      <div className="ut-list">
        {outgoing.map((t) =>
          tradeRow(
            t,
            <button className="ut-btn small" onClick={() => void respondTrade(t.id, 'cancel').then(reload, (e) => setMsg((e as Error).message))}>
              Cancel
            </button>,
          ),
        )}
      </div>
      <h3 className="ut-h">History</h3>
      <div className="ut-list">{history.map((t) => tradeRow(t, null))}</div>
    </>
  );
}

function TradeBuilder({ state, set, onSend }: { state: { to: string; give: OwnedCard[]; want: TradeCard[]; coins: number; parent: string | null }; set: (s: typeof state | null) => void; onSend: () => void }) {
  const [q, setQ] = useState('');
  const mine = offerable().filter((c) => !state.give.includes(c));
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    return cardPool()
      .filter((c) => `${c.player.first} ${c.player.last}`.toLowerCase().includes(t))
      .slice(0, 10);
  }, [q]);
  return (
    <div className="ut-panel" style={{ marginBottom: 10 }}>
      <div className="ut-row" style={{ justifyContent: 'space-between' }}>
        <b>
          {state.parent ? 'Counter offer to' : 'Offer to'} {nameOf(state.to)}
        </b>
        <div className="ut-row" style={{ gap: 6 }}>
          <button className="ut-btn small primary" disabled={!state.give.length && !state.want.length && !state.coins} onClick={onSend}>
            Send offer
          </button>
          <button className="ut-btn small" onClick={() => set(null)}>
            Cancel
          </button>
        </div>
      </div>
      <div className="ut-muted" style={{ margin: '6px 0 2px' }}>You give (tap to remove) · max 10</div>
      <div className="ut-row" style={{ gap: 4, minHeight: 60 }}>
        {state.give.map((c) => (
          <UTCard key={c.uid} card={c} size={58} onClick={() => set({ ...state, give: state.give.filter((x) => x !== c) })} />
        ))}
        <label className="ut-muted" style={{ marginLeft: 8 }}>
          + coins <input type="number" className="on-input" style={{ width: 110 }} value={state.coins || ''} onChange={(e) => set({ ...state, coins: Math.max(0, Math.min(1_000_000, Number(e.target.value) || 0)) })} />
        </label>
      </div>
      <div className="ut-muted" style={{ margin: '6px 0 2px' }}>You want (tap to remove)</div>
      <div className="ut-row" style={{ gap: 4, minHeight: 60 }}>
        {state.want.map((c, i) => (
          <UTCard key={i} card={fromTrade(c)} size={58} onClick={() => set({ ...state, want: state.want.filter((_, j) => j !== i) })} />
        ))}
      </div>
      <div className="ut-row" style={{ gap: 6, marginTop: 6 }}>
        <input className="on-input" placeholder="Search a player you want" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} />
      </div>
      <div className="ut-row" style={{ gap: 4, marginTop: 4 }}>
        {results.map((c) => (
          <UTCard key={c.id} card={newCard(c.id)} size={58} onClick={() => state.want.length < 10 && set({ ...state, want: [...state.want, { base: c.id }] })} />
        ))}
      </div>
      <div className="ut-muted" style={{ margin: '8px 0 2px' }}>Your tradeable cards (not in your squad) · tap to add</div>
      <div className="ut-grid" style={{ ['--cw' as string]: '58px', maxHeight: 180, overflowY: 'auto' }}>
        {mine
          .sort((a, b) => view(b).ovr - view(a).ovr)
          .map((c) => (
            <UTCard key={c.uid} card={c} size={58} onClick={() => state.give.length < 10 && set({ ...state, give: [...state.give, c] })} />
          ))}
      </div>
    </div>
  );
}
