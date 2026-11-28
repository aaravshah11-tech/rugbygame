import { TIERS, type Tier } from '../rank';

/** Rank emblem: a faceted shield in the tier's metal, chevrons for the step, a crown for Legend. Turns slowly in 3D. */
export function RankEmblem({ tier, size = 56, still = false }: { tier: Tier; size?: number; still?: boolean }) {
  const t = TIERS.find((x) => x.id === tier) ?? TIERS[0];
  const i = TIERS.indexOf(t);
  const id = `re-${tier}-${size}`;
  return (
    <span className={`rank-emblem ${still ? 'still' : ''}`} style={{ width: size, height: size * 1.12 }} title={tier}>
      <svg viewBox="0 0 100 112" aria-hidden>
        <defs>
          <linearGradient id={`${id}-m`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={t.c1} />
            <stop offset="0.55" stopColor={t.c2} />
            <stop offset="1" stopColor={t.c1} />
          </linearGradient>
          <linearGradient id={`${id}-f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1b1f2e" />
            <stop offset="1" stopColor="#0b0d16" />
          </linearGradient>
        </defs>
        <path d="M50 4 L92 20 L88 66 Q82 92 50 108 Q18 92 12 66 L8 20 Z" fill={`url(#${id}-m)`} />
        <path d="M50 13 L83 26 L80 64 Q75 85 50 98 Q25 85 20 64 L17 26 Z" fill={`url(#${id}-f)`} />
        <path d="M50 13 L83 26 L50 40 L17 26 Z" fill="rgba(255,255,255,0.06)" />
        {Array.from({ length: Math.min(3, (i % 3) + 1) }, (_, k) => (
          <path key={k} d={`M32 ${56 + k * 11} L50 ${66 + k * 11} L68 ${56 + k * 11}`} stroke={t.c1} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {i >= 4 && <circle cx="50" cy="42" r="6" fill={t.c1} />}
        {tier === 'Legend' && <path d="M34 30 L40 20 L50 28 L60 20 L66 30 Z" fill={t.c1} />}
      </svg>
      <i className="rank-sheen" />
    </span>
  );
}
