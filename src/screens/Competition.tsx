import { useState } from 'react';
import { TeamLogo } from '../ui/logos';
import type { Go } from '../App';
import { nationById } from '../data/nations';
import { TopBar } from '../ui/common';
import { update, useProfile } from '../state/store';
import { buildMatch, nationTeam, occasion } from '../state/teams';
import { nationOvr, simulateScore } from '../state/tournaments';
import { COMP_INFO, compUserFixture, createComp, finishComp, type CompKind } from '../state/comps';
import { finishCompMatch } from '../state/outcomes';
import { FixtureRow, StandingsTable } from './Championship';
import { audio } from '../util/audio';
import { venueFor } from '../data/venues';

/** The six nations' colours as a thin broadcast strip. */
function NationsStrip({ teams }: { teams: string[] }) {
  return (
    <div className="comp-strip" aria-hidden>
      {teams.map((id) => (
        <i key={id} style={{ background: nationById(id).kit.primary }} />
      ))}
    </div>
  );
}

/** The trophy on a slow turntable (CSS 3D, no WebGL needed). */
export function Trophy3D({ size = 120, gold = true }: { size?: number; gold?: boolean }) {
  return (
    <div className="trophy3d" style={{ width: size, height: size * 1.25 }} aria-hidden>
      <div className="trophy3d-spin">
        {[0, 60, 120].map((r) => (
          <svg key={r} viewBox="0 0 100 125" style={{ transform: `rotateY(${r}deg)` }}>
            <defs>
              <linearGradient id={`tg${r}`} x1="0" x2="1">
                <stop offset="0" stopColor={gold ? '#8a6a2a' : '#7c8796'} />
                <stop offset="0.45" stopColor={gold ? '#f1d892' : '#eef2f8'} />
                <stop offset="1" stopColor={gold ? '#9b7630' : '#8994a3'} />
              </linearGradient>
            </defs>
            <path d="M28 8h44v22c0 14-10 26-22 26S28 44 28 30z" fill={`url(#tg${r})`} />
            <path d="M28 14H16c0 14 6 22 14 24M72 14h12c0 14-6 22-14 24" stroke={`url(#tg${r})`} strokeWidth="5" fill="none" />
            <path d="M44 56h12v22H44z" fill={`url(#tg${r})`} />
            <path d="M32 78h36l4 14H28z" fill={`url(#tg${r})`} />
            <rect x="24" y="92" width="52" height="16" rx="2" fill="#1d1a16" stroke={`url(#tg${r})`} strokeWidth="2" />
          </svg>
        ))}
      </div>
      <span className="trophy3d-floor" />
    </div>
  );
}

const STAGE_LABEL: Record<string, string> = { SF: 'SEMI-FINALS', Final: 'FINAL', FW: 'FINALS WEEKEND (2nd v 2nd … 6th v 6th)' };

/** Nations Championship, Nations League and The Prem share this screen. */
export function Competition({ go, kind }: { go: Go; kind: CompKind }) {
  const p = useProfile();
  const c = p.comps[kind] ?? null;
  const info = COMP_INFO[kind];
  const [tab, setTab] = useState<string>('table0');
  const [simMsg, setSimMsg] = useState('');

  if (!c) {
    return (
      <div className="screen">
        <TopBar title={info.title} accent={info.accent} onBack={() => go({ name: 'menu' })} />
        {kind === 'six' && <NationsStrip teams={info.teams} />}
        <p className="muted italic" style={{ margin: 0 }}>{info.blurb} Pick your team.</p>
        <div className="scroll">
          <div className={`nation-grid ${kind === 'six' ? 'six-pick' : ''}`}>
            {info.teams.map((id) => (
              <button
                key={id}
                className="nation-btn"
                style={{ '--tc': nationById(id).kit.primary } as React.CSSProperties}
                onClick={() => {
                  audio.click();
                  update((x) => (x.comps[kind] = createComp(kind, id)));
                }}
              >
                <TeamLogo id={id} />
                <span>
                  <b>{nationById(id).name}</b>
                  <small>OVR {nationOvr(id)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const next = compUserFixture(c);
  const play = () => {
    if (!next) return;
    audio.click();
    const userHome = next.home === c.user;
    const cfg = buildMatch(nationTeam(c.user), nationTeam(userHome ? next.away : next.home), userHome, p);
    cfg.competition = kind;
    Object.assign(cfg, occasion(next.stage));
    const fid = next.id;
    go({ name: 'match', cfg, back: { name: 'comp', kind }, onFinish: (r) => finishCompMatch(cfg, kind, fid, r) });
  };

  const simulate = () => {
    if (!next) return;
    audio.click();
    const userHome = next.home === c.user;
    const cfg = buildMatch(nationTeam(c.user), nationTeam(userHome ? next.away : next.home), userHome, p);
    const sc = simulateScore(nationOvr(next.home), nationOvr(next.away), !next.stage.startsWith('R'));
    const us = userHome ? sc.homeScore : sc.awayScore;
    const them = userHome ? sc.awayScore : sc.homeScore;
    const out = finishCompMatch(cfg, kind, next.id, {
      userScore: us, cpuScore: them, userTries: userHome ? sc.homeTries : sc.awayTries, cpuTries: userHome ? sc.awayTries : sc.homeTries,
      user: { tries: 0, tackles: 0, conversions: 0, passes: 0, penalties: 0, dropGoals: 0 },
    });
    setSimMsg(`${nationById(c.user).name} ${us} – ${them} ${nationById(userHome ? next.away : next.home).name}. ${out.lines.slice(1).join(' ')}`);
  };

  const league = c.fixtures.filter((f) => f.stage.startsWith('R'));
  const knockouts = c.fixtures.filter((f) => !f.stage.startsWith('R'));
  const stageText = c.stage === 'league' ? `Round ${Math.min(c.round, c.rounds)}/${c.rounds}` : c.stage === 'semi' ? 'Semi-finals' : c.stage === 'final' ? 'Final' : 'Complete';
  const tabs = [...c.groups.map((g, i) => ({ id: `table${i}`, label: c.groups.length > 1 ? g.name : 'Table' })), { id: 'fixtures', label: 'Fixtures' }];

  return (
    <div className={`screen comp-hub comp-${kind}`}>
      <TopBar
        title={`${info.title} ${info.accent}`}
        accent={stageText}
        onBack={() => go({ name: 'menu' })}
        right={
          <button className="btn ghost" onClick={() => confirm('Abandon this competition?') && update((x) => (x.comps[kind] = null))}>
            Quit
          </button>
        }
      />
      {kind === 'six' && <NationsStrip teams={info.teams} />}
      <div className="row" style={{ flex: 1, minHeight: 0, alignItems: 'stretch' }}>
        <div className="card" style={{ flex: 1.3, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div className="tabs">
            {tabs.map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="scroll" style={{ marginTop: 8 }}>
            {tab === 'fixtures' ? (
              <>
                {knockouts.length > 0 &&
                  ['SF', 'Final', 'FW'].map((st) =>
                    knockouts.some((f) => f.stage === st) ? (
                      <div key={st} style={{ marginBottom: 8 }}>
                        <div className="muted italic" style={{ fontSize: 12 }}>{STAGE_LABEL[st]}</div>
                        {knockouts.filter((f) => f.stage === st).map((f) => (
                          <FixtureRow key={f.id} f={f} user={c.user} />
                        ))}
                      </div>
                    ) : null,
                  )}
                {Array.from({ length: c.rounds }, (_, i) => i + 1).map((r) => (
                  <div key={r} style={{ marginBottom: 8 }}>
                    <div className="muted italic" style={{ fontSize: 12 }}>ROUND {r}</div>
                    {league.filter((f) => f.stage === `R${r}`).map((f) => (
                      <FixtureRow key={f.id} f={f} user={c.user} />
                    ))}
                  </div>
                ))}
              </>
            ) : (
              (() => {
                const g = c.groups[Number(tab.replace('table', '')) || 0];
                const top = kind === 'prem' ? 4 : kind === 'league' ? 1 : 0;
                return <StandingsTable teams={g.teams} fixtures={league} user={c.user} highlightTop={top} />;
              })()
            )}
          </div>
        </div>
        <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', textAlign: 'center', justifyContent: 'center' }}>
          {c.stage === 'done' ? (
            <>
              <Trophy3D size={110} />
              <h2>{c.champion === c.user ? 'Champions!' : `${nationById(c.champion!).name} win`}</h2>
              <button className="btn primary" onClick={() => update((x) => (x.comps[kind] = null))}>
                Play again
              </button>
            </>
          ) : c.eliminated ? (
            <>
              <h2>Out</h2>
              <p className="muted">{nationById(c.user).name} are out. See who wins?</p>
              <button className="btn primary" onClick={() => update((x) => x.comps[kind] && finishComp(x.comps[kind]!))}>
                Simulate the rest
              </button>
            </>
          ) : (
            <>
              <Trophy3D size={84} />
              {next ? (
                <div className="fx-card">
                  <div className="fx-stadium" aria-hidden>
                    <svg viewBox="0 0 200 60" preserveAspectRatio="none">
                      <path d="M0 60 L0 34 Q40 14 100 12 Q160 14 200 34 L200 60 Z" fill="rgba(255,255,255,0.05)" />
                      <path d="M10 60 L14 38 Q60 24 100 23 Q140 24 186 38 L190 60 Z" fill="rgba(255,255,255,0.05)" />
                      {[22, 62, 138, 178].map((x) => (
                        <g key={x}>
                          <line x1={x} x2={x} y1="6" y2="30" stroke="rgba(255,255,255,0.2)" />
                          <rect x={x - 6} y="2" width="12" height="5" rx="1" fill="rgba(255,250,230,0.55)" />
                        </g>
                      ))}
                    </svg>
                  </div>
                  <small className="fx-round">
                    {next.stage.startsWith('R') ? `Round ${next.stage.slice(1)}` : next.stage === 'SF' ? 'Semi-final' : next.stage === 'FW' ? 'Finals weekend' : 'Final'}
                  </small>
                  <div className="fx-teams">
                    <span>
                      <TeamLogo id={next.home} size={40} />
                      <b>{nationById(next.home).short}</b>
                    </span>
                    <em>v</em>
                    <span>
                      <TeamLogo id={next.away} size={40} />
                      <b>{nationById(next.away).short}</b>
                    </span>
                  </div>
                  <small className="fx-venue">{venueFor(next.home).name}</small>
                </div>
              ) : (
                <h3>{nationById(c.user).name}</h3>
              )}
              <button className="btn primary" style={{ minHeight: 54, fontSize: 19, width: '100%' }} disabled={!next} onClick={play}>
                Play match
              </button>
              <button className="btn ghost" style={{ width: '100%' }} disabled={!next} onClick={simulate}>
                Simulate result
              </button>
              {simMsg && <div className="muted" style={{ fontSize: 13 }}>{simMsg}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
