/**
 * Broadcast touches (Gameplay 2.0): a stats flash along the bottom at set-piece stoppages
 * (possession, territory, tackles, metres, line breaks, penalties), rotating through them.
 */
import type { MatchEngine } from '../engine';

let n = 0;
let lastAt = -999;

export function resetBroadcast() {
  n = 0;
  lastAt = -999;
}

export function statFlash(eng: MatchEngine) {
  if (eng.simBot || eng.cfg.drill || eng.fun?.rumble) return;
  const now = (eng.half - 1) * 2400 + eng.gameSec;
  // not in the first few minutes, and not at every stoppage
  if (now < 300 || now - lastAt < 420) return;
  lastAt = now;
  const st = eng.matchStats();
  const m = eng.ms;
  const items: { label: string; a: number; b: number; pct?: boolean }[] = [
    { label: 'Possession', a: st.possession[0], b: st.possession[1], pct: true },
    { label: 'Territory', a: st.territory[0], b: st.territory[1], pct: true },
    { label: 'Tackles made', a: m.tackles[0], b: m.tackles[1] },
    { label: 'Metres made', a: Math.round(m.metres[0]), b: Math.round(m.metres[1]) },
    { label: 'Line breaks', a: m.breaks[0], b: m.breaks[1] },
    { label: 'Penalties conceded', a: m.pens[0], b: m.pens[1] },
  ];
  const it = items[n++ % items.length];
  eng.emit({ type: 'statFlash', label: it.label, a: it.a, b: it.b, pct: !!it.pct });
}
