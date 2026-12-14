/**
 * Gameplay 2.0: fatigue, replacements and injuries. Tired players get replaced from the bench in
 * the second half (both sides; yours too unless you make your own changes), fresh legs from the
 * bench make a difference late on, and the odd knock forces a change. Injuries are short and
 * non-graphic: the player gets treatment and walks off.
 */
import type { MatchEngine } from '../engine';
import { displayName, effectiveRatings } from '../../data/players';
import { CFG } from '../gameConfig';
import { rand } from '../../util/rng';
import type { P, Side } from './shared';

const used: [Set<number>, Set<number>] = [new Set(), new Set()];
let nextCheck = 0;

export function resetSubs(eng: MatchEngine) {
  used[0] = eng.subsUsed;
  used[1] = new Set();
  nextCheck = 0;
}

const isFwd = (n: number) => n <= 8;

/** Bring a bench player on for p (same unit where possible). */
export function replace(eng: MatchEngine, p: P, why: 'tired' | 'injury' | 'tactical'): boolean {
  const side = p.side;
  const team = side === 0 ? eng.cfg.user : eng.cfg.cpu;
  const bench = team.bench ?? [];
  if (side === 0) used[0] = eng.subsUsed;
  let idx = bench.findIndex((pl, i) => !used[side].has(i) && isFwd(pl.position) === isFwd(p.num));
  if (idx < 0) idx = bench.findIndex((_, i) => !used[side].has(i));
  if (idx < 0) return false;
  const pl = bench[idx];
  used[side].add(idx);
  const off = p.name;
  p.data = pl;
  p.r = effectiveRatings(pl, team.boost ?? {});
  p.name = displayName(pl);
  p.stamina = 1;
  p.injured = false;
  if (eng.nameFor === p) eng.nameFor = null;
  eng.emit({ type: 'sub', side, on: p.name, off, num: p.num, why });
  if (!eng.simBot) eng.say(why === 'injury' ? 'Injury replacement' : 'Substitution', 'info', `${p.name} on for ${off}`);
  return true;
}

/** Every few game seconds: tired players come off in the second half. */
export function tickSubs(eng: MatchEngine) {
  if (eng.cfg.drill || eng.cfg.live || eng.fun?.rumble) return;
  const now = (eng.half - 1) * 2400 + eng.gameSec;
  if (now < nextCheck) return;
  nextCheck = now + 60;
  const S = CFG.subs;
  if (now < S.fromMin * 60) return;
  for (const side of [0, 1] as Side[]) {
    if (side === 0 && !eng.cfg.autoSubs) continue;
    const tired = eng.teams[side]
      .filter((p) => p.state !== 'off' && p !== eng.controlled && p !== eng.ball.carrier && p.stamina < S.tiredBelow)
      .sort((a, b) => a.stamina - b.stamina)[0];
    // front rows and back rows come off around the hour regardless (impact subs)
    const impact = now > S.impactMin * 60 && eng.teams[side].find((p) => p.state !== 'off' && (p.num <= 3 || p.num === 9) && p.stamina < 0.8 && p !== eng.ball.carrier);
    const p = tired ?? (impact || null);
    if (p && rand.chance(0.6)) replace(eng, p, 'tired');
  }
}

/** A knock in contact: the player gets treatment and comes off (or plays on hampered). */
export function maybeInjury(eng: MatchEngine, a: P, b: P, big: boolean) {
  if (eng.cfg.drill || eng.cfg.live || eng.fun?.rumble) return;
  const k = CFG.subs.injuryChance * (big ? 3 : 1);
  if (!rand.chance(k)) return;
  const p = rand.chance(0.5) ? a : b;
  if (p.injured || p.state === 'off') return;
  p.injured = true;
  p.timer = Math.max(p.timer, 2.4);
  if (!eng.simBot) {
    eng.pop('INJURY', 'bad');
    eng.say(`${p.name} needs treatment`, 'info', 'The medics are on');
  }
  eng.emit({ type: 'injury', name: p.name, team: eng.teamShort(p.side) });
  // off at the next stoppage, if there's anyone left on the bench; otherwise he plays on hurt
  eng.after(4, () => {
    if (!p.injured) return;
    if (!replace(eng, p, 'injury')) {
      p.r = { ...p.r, pace: p.r.pace - 8, strength: p.r.strength - 6 };
      p.injured = false;
    }
  });
}
