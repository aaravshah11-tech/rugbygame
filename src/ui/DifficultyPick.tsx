import type { Difficulty } from '../state/types';
import { LEVELS, TUNING } from '../game/difficulty';
import { Seg } from './common';

/** The difficulty picker: five levels, what each one means, and the optional Adaptive switch. */
export function DifficultyPick({ value, onChange, adaptive, onAdaptive }: { value: Difficulty; onChange: (d: Difficulty) => void; adaptive?: boolean; onAdaptive?: (on: boolean) => void }) {
  const t = TUNING[value] ?? TUNING.medium;
  return (
    <div className="diff-pick">
      <Seg<Difficulty> value={value} options={LEVELS.map((l) => ({ v: l, label: l === 'medium' ? 'Med' : TUNING[l].label }))} onChange={onChange} />
      <div className="diff-blurb">{t.blurb}</div>
      <div className="diff-meta">
        <span>Rewards ×{t.reward}</span>
        {onAdaptive && (
          <button className={`diff-adapt ${adaptive ? 'on' : ''}`} onClick={() => onAdaptive(!adaptive)}>
            Adaptive {adaptive ? 'on' : 'off'}
          </button>
        )}
      </div>
      {onAdaptive && adaptive && <div className="diff-blurb small">Adaptive nudges this level slightly after each match: tougher when you win, easier when you lose.</div>}
    </div>
  );
}
