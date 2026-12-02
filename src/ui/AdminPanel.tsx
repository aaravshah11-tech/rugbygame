import { useMemo, useState } from 'react';
import { update, useProfile } from '../state/store';
import { audio } from '../util/audio';
import { PACKS, SEASON, SPECIALS, type SpecialType } from '../ut/config';
import { cardPool } from '../ut/pool';
import { newCard, updateUT, useUT } from '../ut/store';
import { UTCard } from '../ut/Card';
import { packName } from '../ut/progress';
import { devRank, PASS_LEVELS, PASS_XP, TIERS, useRank } from '../online/rank';
import { ACHIEVEMENTS } from '../online/achievements';
import { getOnline } from '../online/api';
import { PLAYBOOK } from '../screens/SetPlays';
import { MASTER_AT } from '../state/mastery';

const flag = (k: string) => {
  try {
    return localStorage.getItem(k) === '1';
  } catch {
    return false;
  }
};
const setFlag = (k: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(k, '1');
    else localStorage.removeItem(k);
  } catch {
    /* private mode */
  }
};

/**
 * Admin panel (owner only): opened by double-tapping the ball on the menu and entering the
 * passcode. Coins, packs, any player card, season pass XP and a few resets.
 * The code only stops casual players on this device: it is in the game's code, not a real lock.
 */
const PASSCODE = '0022';

export function AdminPanel({ onClose }: { onClose: () => void }) {
  // the code is asked for every time the panel opens
  const [ok, setOk] = useState(false);
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  if (!ok) {
    return (
      <div className="sheet" onClick={onClose}>
        <div className="card admin-lock" onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center', maxWidth: 320 }}>
          <h2>Dev Panel</h2>
          <p className="muted">Enter the passcode</p>
          <div className="admin-dots">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} className={i < code.length ? 'on' : ''} />
            ))}
          </div>
          {wrong && <p style={{ color: '#ff6b81', margin: '4px 0' }}>Wrong passcode</p>}
          <div className="admin-pad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
              <button
                key={k}
                className="btn ghost"
                onClick={() => {
                  audio.click();
                  setWrong(false);
                  if (k === 'C') return setCode('');
                  if (k === '⌫') return setCode(code.slice(0, -1));
                  const next = (code + k).slice(0, 4);
                  setCode(next);
                  if (next.length === 4) {
                    if (next === PASSCODE) {
                      audio.coin();
                      setOk(true);
                    } else {
                      setWrong(true);
                      setTimeout(() => setCode(''), 400);
                    }
                  }
                }}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }
  return <Admin onClose={onClose} />;
}

function Admin({ onClose }: { onClose: () => void }) {
  const p = useProfile();
  const ut = useUT();
  const [amount, setAmount] = useState(100000);
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const [special, setSpecial] = useState<SpecialType | ''>('');
  const say = (m: string) => {
    setMsg(m);
    audio.coin();
  };
  const rank = useRank();
  const on = getOnline();
  const [, refresh] = useState(0);
  const toggle = (k: string, label: string) => {
    const v = !flag(k);
    setFlag(k, v);
    refresh((x) => x + 1);
    say(`${label} ${v ? 'on' : 'off'} (reopen the game to apply)`);
  };
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    return cardPool()
      .filter((c) => `${c.player.first} ${c.player.last} ${c.team}`.toLowerCase().includes(t))
      .slice(0, 12);
  }, [q]);
  return (
    <div className="sheet" onClick={onClose}>
      <div className="card admin" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, maxHeight: '90vh', overflowY: 'auto', textAlign: 'left' }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Dev Panel</h2>
          <button className="btn ghost" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        {msg && <p className="save-msg">{msg}</p>}

        <h3 className="admin-h">Coins · balance {p.coins.toLocaleString()}</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {[10000, 100000, 1000000].map((n) => (
            <button key={n} className="btn cyan" onClick={() => (update((x) => (x.coins += n)), say(`+${n.toLocaleString()} coins`))}>
              +{n.toLocaleString()}
            </button>
          ))}
          <input type="number" aria-label="Amount" value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} className="admin-input" />
          <button className="btn primary" onClick={() => (update((x) => (x.coins = Math.max(0, x.coins + amount))), say(`${amount >= 0 ? '+' : ''}${amount.toLocaleString()} coins`))}>
            Add
          </button>
          <button className="btn ghost" onClick={() => (update((x) => (x.coins = Math.max(0, amount))), say(`Balance set to ${Math.max(0, amount).toLocaleString()}`))}>
            Set to
          </button>
        </div>

        <h3 className="admin-h">Ultimate Team packs {ut.started ? `· ${ut.packs.length} unopened` : '· start Ultimate Team first'}</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {PACKS.filter((x) => x.inStore).map((d) => (
            <button key={d.id} className="btn ghost" disabled={!ut.started} onClick={() => (updateUT((s) => s.packs.push(d.id)), say(`${packName(d.id)} added to My Packs`))}>
              + {d.name}
            </button>
          ))}
          <button className="btn ghost" disabled={!ut.started} onClick={() => (updateUT((s) => (s.items.posChange += 5)), say('+5 position changes'))}>
            + 5 position changes
          </button>
        </div>

        <h3 className="admin-h">Give a player card</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <input placeholder="Search a name or team (e.g. Shah, Dupont, NZL)" value={q} onChange={(e) => setQ(e.target.value)} className="admin-input" style={{ flex: 1, minWidth: 220 }} />
          <select aria-label="Card version" value={special} onChange={(e) => setSpecial(e.target.value as SpecialType | '')} className="admin-input">
            <option value="">Normal card</option>
            {(Object.keys(SPECIALS) as SpecialType[])
              .filter((k) => k !== 'icon' && k !== 'evo')
              .map((k) => (
                <option key={k} value={k}>
                  {SPECIALS[k].name}
                </option>
              ))}
          </select>
        </div>
        <div className="admin-cards">
          {results.map((c) => {
            const card = newCard(c.id, special && c.league !== 'ICON' ? { special } : {});
            return (
              <UTCard
                key={c.id + special}
                card={card}
                size={84}
                onClick={() => {
                  if (!ut.started) return setMsg('Start Ultimate Team first');
                  updateUT((s) => s.cards.push(newCard(c.id, special && c.league !== 'ICON' ? { special } : {})));
                  say(`${c.player.first} ${c.player.last} added to your club`);
                }}
              />
            );
          })}
        </div>

        <h3 className="admin-h">Progress</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn ghost" disabled={!ut.started} onClick={() => (updateUT((s) => (s.season.xp = SEASON.levels * SEASON.xpPerLevel)), say('Season pass maxed: claim the rewards in Objectives'))}>
            Max season pass
          </button>
          <button className="btn ghost" disabled={!ut.started} onClick={() => (updateUT((s) => (s.rivals = { ...s.rivals, division: 1, best: 1, points: 0 })), say('Rivals: Division 1'))}>
            Rivals to Division 1
          </button>
          <button className="btn ghost" disabled={!ut.started} onClick={() => (updateUT((s) => (s.champions = { ...s.champions, qualified: true })), say('Qualified for Champions'))}>
            Qualify for Champions
          </button>
          <button className="btn ghost" onClick={() => (update((x) => (x.daily.pendingReward = 1000)), say('Daily reward ready to claim'))}>
            Daily reward ready
          </button>
        </div>
        <h3 className="admin-h">Online · {on.me ? `${on.me.username} · code ${on.me.friend_code}` : on.status} · {rank.rp} RP · season {rank.season}</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {TIERS.map((t) => (
            <button key={t.id} className="btn ghost" onClick={() => (devRank({ rp: t.at + 10 }), say(`Rank set to ${t.id}`))}>
              {t.id}
            </button>
          ))}
          <button className="btn ghost" onClick={() => (devRank({ rp: rank.rp + 100 }), say('+100 RP'))}>
            +100 RP
          </button>
          <button className="btn ghost" onClick={() => (devRank({ xp: PASS_LEVELS * PASS_XP }), say('Online season pass maxed: claim in Season'))}>
            Max online pass
          </button>
          <button className="btn ghost" onClick={() => (devRank({ pendingTier: 'Gold' }), say('Fake finished season (Gold) waiting in Season'))}>
            Test season rewards
          </button>
          <button className="btn ghost" onClick={() => confirm('Reset online rank, pass and head-to-heads?') && (devRank({ reset: true }), say('Online rank reset'))}>
            Reset rank
          </button>
        </div>

        <h3 className="admin-h">Your record · {p.stats.matches} matches · {p.stats.wins} wins · {p.stats.tries} tries</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn ghost" onClick={() => (update((x) => ((x.stats.matches += 10), (x.stats.wins += 10), (x.stats.tries += 40), (x.stats.tackles += 100))), say('+10 wins, +40 tries (levels up)'))}>
            +10 wins
          </button>
          <button className="btn ghost" onClick={() => (update((x) => (x.daily.streak = 7)), say('Daily streak: day 7'))}>
            Streak day 7
          </button>
          <button className="btn ghost" onClick={() => (update((x) => (x.tutorial = { done: false, rewarded: !!x.tutorial?.rewarded, offered: false })), say('Tutorial will be offered again'))}>
            Re-offer tutorial
          </button>
          <button className="btn ghost" onClick={() => (update((x) => (x.trophies.championship += 1)), say('+1 trophy'))}>
            +1 trophy
          </button>
        </div>

        <h3 className="admin-h">Modes</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn ghost" onClick={() => (update((x) => (x.kickLevels = Object.fromEntries(['easy', 'medium', 'hard', 'vhard', 'extreme'].map((k) => [k, { best: 10, passed: true }])))), say('All kicking levels unlocked'))}>
            Unlock all kicking
          </button>
          <button className="btn ghost" onClick={() => (update((x) => ['passing', 'tackling', 'kicking', 'setpieces'].forEach((d) => (x.trainingDone[d] = true))), say('All training drills cleared'))}>
            Clear all drills
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              const u = Object.fromEntries([...PLAYBOOK.map((x) => x.id), ...(p.settings.customPlays ?? []).map((c) => 'custom:' + c.id)].map((id) => [id, MASTER_AT]));
              localStorage.setItem('tl-play-uses', JSON.stringify(u));
              say('All set plays mastered');
            }}
          >
            Master all set plays
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              localStorage.setItem('tl-achievements', JSON.stringify({ counters: {}, unlocked: Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, 'gold'])) }));
              say('All achievements gold (reopen the game)');
            }}
          >
            All achievements
          </button>
          <button className="btn ghost" onClick={() => confirm('Reset Six Nations, Nations League, The Prem and the World Cup?') && (update((x) => ((x.comps = {}), (x.worldCup = null))), say('Tournaments reset'))}>
            Reset tournaments
          </button>
        </div>

        <h3 className="admin-h">Tools</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className={`btn ${flag('tl-dev-overlay') ? 'primary' : 'ghost'}`} onClick={() => toggle('tl-dev-overlay', 'Performance overlay')}>
            FPS / ping overlay
          </button>
          <button className={`btn ${flag('tl-dev-fast') ? 'primary' : 'ghost'}`} onClick={() => toggle('tl-dev-fast', 'Fast match clock')}>
            Fast match clock (20x)
          </button>
          <button className="btn ghost" onClick={() => say(`${navigator.userAgent.match(/iPhone|iPad|Android|Mac|Windows/)?.[0] ?? 'Device'} · ${innerWidth}x${innerHeight} @${devicePixelRatio}x · graphics ${document.documentElement.dataset.gfx} · ${(navigator as unknown as { deviceMemory?: number }).deviceMemory ?? '?'} GB`)}>
            Device info
          </button>
          <button className="btn ghost" onClick={() => location.reload()}>
            Reload game
          </button>
        </div>
        <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Changes only affect this device's save.</p>
      </div>
    </div>
  );
}
