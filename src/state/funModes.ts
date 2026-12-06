/**
 * Update Day modes: Rugby Rumble (arcade), Blitz (90 seconds) and Chaos. Builds their match
 * configs and handles the result (stats, achievements, "Play again").
 */
import type { Go } from '../App';
import type { MatchOutcome } from '../screens/MatchScreen';
import type { EngineResult, MatchConfig } from '../game/types';
import { randomModifier, modifierInfo, type Modifier } from '../game/engine/fun';
import { bump } from '../online/achievements';
import { getProfile } from './store';
import { buildMatch, nationTeam } from './teams';
import { finishQuick } from './outcomes';
import { equippedKit, equippedCelebration, equippedTackle } from './locker';
import { noteMission } from './missions';
import { addLadderPoints } from '../online/ladder';

export interface FunOpts {
  home: string;
  away: string;
  mode: 'rumble' | 'blitz' | 'normal';
  chaos?: boolean;
  bigHead?: boolean;
  snow?: boolean;
  sevens?: boolean;
  venue?: string;
}

export function funConfig(o: FunOpts): MatchConfig {
  const base = buildMatch(nationTeam(o.home), nationTeam(o.away), true, getProfile());
  const kit = equippedKit();
  if (kit) base.user = { ...base.user, kit };
  const cfg: MatchConfig = { ...base, celebration: equippedCelebration(), tackleStyle: equippedTackle(), venue: o.venue || base.venue };
  if (o.mode === 'rumble') Object.assign(cfg, { rumble: true, halfMinutes: 3, rules: 'arcade', importance: 0.95 });
  if (o.mode === 'blitz') Object.assign(cfg, { blitz: true, sevens: true, halfMinutes: 0.75, rules: 'arcade' });
  if (o.sevens && o.mode === 'normal') Object.assign(cfg, { sevens: true, halfMinutes: Math.min(cfg.halfMinutes, 3) });
  if (o.chaos) cfg.chaos = randomModifier();
  if (o.bigHead) cfg.bigHead = true;
  if (o.snow) cfg.snow = true;
  return cfg;
}

const CHAOS_KEY = 'tl-chaos-wins';
export function chaosWins(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(CHAOS_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

/** After a Rumble / Blitz / Chaos match: the usual rewards plus the new stats and an instant rematch. */
export function finishFun(go: Go, o: FunOpts, cfg: MatchConfig, r: EngineResult, back: import('../App').Route): MatchOutcome {
  const out = finishQuick(cfg, r);
  const won = r.userScore > r.cpuScore;
  const f = r.fun;
  const lines = [...out.lines];
  if (cfg.rumble) {
    bump('rumblePoints', r.userScore);
    if (won) bump('rumbleWins');
    if (f) {
      if (f.megaHits) bump('megaHits', f.megaHits);
      if (f.powerups) bump('powerups', f.powerups);
      lines.push(`${f.megaHits} MEGA HIT${f.megaHits === 1 ? '' : 'S'} · ${f.powerups} power-up${f.powerups === 1 ? '' : 's'}`);
    }
    if (r.userTries) noteMission('rumbleTry', r.userTries);
    if (f?.megaHits) noteMission('megaHits', f.megaHits);
  }
  if (cfg.blitz && won) {
    bump('blitzWins');
    noteMission('blitzWin');
  }
  if (cfg.chaos) {
    const m = modifierInfo(cfg.chaos as Modifier);
    lines.push(`Chaos: ${m?.icon} ${m?.name}`);
    if (won) {
      bump('chaosWins');
      const w = chaosWins();
      w[cfg.chaos] = (w[cfg.chaos] ?? 0) + 1;
      try {
        localStorage.setItem(CHAOS_KEY, JSON.stringify(w));
      } catch {
        /* private mode */
      }
    }
  }
  noteMission('match');
  if (won) noteMission('win');
  if (cfg.rumble || cfg.blitz) addLadderPoints(won ? (cfg.rumble ? 30 : 20) : r.userScore === r.cpuScore ? 10 : 5, cfg.rumble ? 'Rumble' : 'Blitz');
  return {
    ...out,
    lines,
    actions: [{ label: 'Play again', primary: true, run: () => playFun(go, o, back) }],
  };
}

export function playFun(go: Go, o: FunOpts, back: import('../App').Route) {
  const cfg = funConfig(o);
  go({ name: 'match', cfg, back, onFinish: (r) => finishFun(go, o, cfg, r, back) });
}
