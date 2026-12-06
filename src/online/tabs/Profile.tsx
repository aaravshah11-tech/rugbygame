import { useEffect, useState } from 'react';
import type { Go } from '../../App';
import { NATIONS, CLUBS, SCHOOLS, nationById } from '../../data/nations';
import { TeamLogo } from '../../ui/logos';
import { accountEmail, friendStats, linkEmail, profileOf, removeFriend, signInWithEmail, squadMatches, updateProfile, useOnline, type Stats } from '../api';
import { ACHIEVEMENTS, achievementById, facts, getAchievements, tierOf } from '../achievements';
import { MiniBadge } from '../Hub';
import { ClipGallery } from './Clips';
import { getRank, tierOf as rankTier } from '../rank';
import { RankEmblem } from '../world/RankEmblem';

const MEDAL: Record<string, string> = { bronze: '🥉', silver: '🥈', gold: '🥇' };

/** Profile card: you or a friend. Username, badge, level, favourite team, top 3 achievements,
 * best stats and Friends League trophies; your own adds every achievement, clips and account. */
export function ProfileTab({ id, onBack, go }: { id: string; onBack?: () => void; go: Go }) {
  const o = useOnline();
  const p = profileOf(id);
  const mine = id === o.me?.id;
  const [stats, setStats] = useState<Stats | null>(null);
  const [h2h, setH2h] = useState<{ w: number; l: number; d: number }>({ w: 0, l: 0, d: 0 });
  useEffect(() => {
    friendStats().then((all) => setStats(all.find((s) => s.user_id === id) ?? null), () => {});
    if (!mine)
      squadMatches().then((m) => {
        const r = { w: 0, l: 0, d: 0 };
        for (const x of m) {
          const meFirst = x.player_id === o.me?.id && x.owner_id === id;
          const themFirst = x.player_id === id && x.owner_id === o.me?.id;
          if (!meFirst && !themFirst) continue;
          const mine2 = meFirst ? x.player_score - x.owner_score : x.owner_score - x.player_score;
          if (mine2 > 0) r.w++;
          else if (mine2 < 0) r.l++;
          else r.d++;
        }
        setH2h(r);
      }, () => {});
  }, [id, mine, o.me?.id]);
  if (!p) return <p className="ut-muted">Not a friend any more.</p>;
  const fav = p.fav_team ? nationById(p.fav_team) : null;
  const leagueWins = (p.trophies ?? []).filter((t) => t.kind === 'league');
  const f = mine ? facts() : null;
  return (
    <>
      {onBack && (
        <button className="ut-btn small" onClick={onBack} style={{ marginBottom: 8 }}>
          ‹ Back to my profile
        </button>
      )}
      <div
        className={`on-pcard holo fr-${p.badge?.look?.frame || 'none'}`}
        style={{ ['--pc1' as string]: p.badge?.c1 ?? '#0e1b45' }}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty('--hx', `${((e.clientX - r.left) / r.width) * 100}%`);
          e.currentTarget.style.setProperty('--hy', `${((e.clientY - r.top) / r.height) * 100}%`);
        }}
      >
        {p.badge?.look?.banner && <i className="holo-banner" style={{ background: p.badge.look.banner }} aria-hidden />}
        <i className="holo-sheen" aria-hidden />
        <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
          <MiniBadge p={p} size={92} />
          <span className="ut-chip">LV {p.level}</span>
        </div>
        <div className="holo-rank">
          <RankEmblem tier={rankTier(mine ? getRank().rp : stats?.rp ?? 0).id} size={54} />
          <small>{rankTier(mine ? getRank().rp : stats?.rp ?? 0).id}</small>
        </div>
        <div>
          <b className="on-name">{p.username}</b>
          <div className="ut-row" style={{ gap: 6, margin: '4px 0 8px' }}>
            {fav && (
              <span className="ut-chip">
                <TeamLogo id={fav.id} size={16} /> {fav.name}
              </span>
            )}
            {leagueWins.length > 0 && <span className="ut-chip" style={{ background: 'rgba(242,201,76,0.2)', color: '#f2c94c' }}>🏆 {leagueWins.length} Friends League title{leagueWins.length > 1 ? 's' : ''}</span>}
            {!mine && (
              <span className="ut-chip">
                Squad H2H {h2h.w}W {h2h.d}D {h2h.l}L
              </span>
            )}
          </div>
          <div className="ut-row" style={{ gap: 6 }}>
            {(p.achievements ?? []).slice(0, 3).map((a) => {
              const def = achievementById(a.id);
              return def ? (
                <span key={a.id} className="ut-chip" title={def.desc}>
                  {MEDAL[a.tier]} {def.name}
                </span>
              ) : null;
            })}
            {(p.achievements ?? []).length === 0 && <span className="ut-muted">No achievements yet</span>}
          </div>
        </div>
      </div>
      {stats && (
        <div className="on-grid2" style={{ marginTop: 10 }}>
          {[
            ['Matches', stats.matches],
            ['Wins', stats.wins],
            ['Tries', stats.tries],
            ['Best streak', stats.best_streak],
            ['Kicking best', stats.kick_best],
            ['UT rating', stats.ut_rating || '–'],
            ['Rivals', `Div ${stats.rivals_div}`],
            ['Tries this week', stats.week_tries],
          ].map(([k, v]) => (
            <div key={k} className="on-stat">
              <b>{v}</b>
              <small>{k}</small>
            </div>
          ))}
        </div>
      )}
      {mine ? <MyProfileExtras go={go} f={f!} /> : (
        <button
          className="ut-btn small danger"
          style={{ marginTop: 12 }}
          onClick={async () => {
            if (!confirm(`Remove ${p.username} from your friends?`)) return;
            await removeFriend(p.id);
            onBack?.();
          }}
        >
          Remove friend
        </button>
      )}
    </>
  );
}

function MyProfileExtras({ go, f }: { go: Go; f: ReturnType<typeof facts> }) {
  const o = useOnline();
  const [email, setEmail] = useState('');
  const [linked, setLinked] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const unlocked = getAchievements().unlocked;
  useEffect(() => void accountEmail().then(setLinked, () => {}), []);
  const teams = [...NATIONS, ...CLUBS, ...SCHOOLS];
  return (
    <>
      <h3 className="ut-h">Favourite team</h3>
      <select className="on-input" style={{ maxWidth: 260 }} value={o.me?.fav_team ?? ''} onChange={(e) => void updateProfile({ fav_team: e.target.value || null })}>
        <option value="">None</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <h3 className="ut-h">
        Achievements <small>{Object.keys(unlocked).length} / {ACHIEVEMENTS.length} unlocked</small>
      </h3>
      {(['Attack', 'Defence', 'Kicking', 'Ultimate Team', 'Social', 'Legend'] as const).map((cat) => (
        <div key={cat} style={{ marginBottom: 8 }}>
          <div className="ut-muted" style={{ fontWeight: 800, margin: '4px 0' }}>{cat}</div>
          <div className="on-achs">
            {ACHIEVEMENTS.filter((a) => a.cat === cat).map((a) => {
              const t = tierOf(a, f);
              const v = a.value(f);
              const next = a.low ? a.tiers.find((x) => !(v > 0 && v <= x)) : a.tiers.find((x) => v < x);
              return (
                <div key={a.id} className={`on-ach ${t ? '' : 'locked'}`} title={a.desc}>
                  <span className="m">{t ? MEDAL[t] : '🔒'}</span>
                  <div>
                    <b>{a.name}</b>
                    <div className="ut-muted" style={{ fontSize: 11 }}>
                      {a.desc}: {v}
                      {next !== undefined ? ` / ${next}` : ' ✓'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <h3 className="ut-h">Try clips</h3>
      <ClipGallery />
      <h3 className="ut-h">Keep your account on a new phone</h3>
      <div className="ut-panel">
        {linked ? (
          <p className="ut-muted">Linked to {linked}. On a new phone: Online → Profile → "Sign in on this phone" with that email.</p>
        ) : (
          <p className="ut-muted">Right now your account lives on this phone only. Add an email to keep it (it's only used to sign in, never shown to anyone).</p>
        )}
        <div className="ut-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
          <input className="on-input" type="email" placeholder="email address" value={email} onChange={(e) => setEmail(e.target.value)} />
          {!linked && (
            <button
              className="ut-btn small primary"
              disabled={!email.includes('@')}
              onClick={async () => {
                try {
                  await linkEmail(email);
                  setMsg('Check your email and tap the link to confirm.');
                } catch (e) {
                  setMsg((e as Error).message);
                }
              }}
            >
              Link email
            </button>
          )}
          <button
            className="ut-btn small"
            disabled={!email.includes('@')}
            onClick={async () => {
              try {
                await signInWithEmail(email);
                setMsg('Check your email on this phone and tap the link.');
              } catch (e) {
                setMsg((e as Error).message);
              }
            }}
          >
            Sign in on this phone
          </button>
        </div>
        {msg && <p className="ut-muted">{msg}</p>}
      </div>
      <button className="ut-btn small" style={{ marginTop: 10 }} onClick={() => go({ name: 'settings' })}>
        Cloud save in Settings
      </button>
    </>
  );
}
