import { BRAND, nameParts } from '../brand';

/**
 * The Season 2 mark: a chevron badge with a rugby ball punching through a line (the gain line),
 * next to the wordmark. The second half of the name is set in the accent colour.
 * `animated`: the splash version (line draws, ball bursts through, letters slam in).
 */
export function LogoMark({ size = 40, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg className={`lmark ${animated ? 'anim' : ''}`} viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      <defs>
        <linearGradient id="lm-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--neon-hi)" />
          <stop offset="1" stopColor="var(--neon-lo)" />
        </linearGradient>
      </defs>
      {/* badge: a forward-leaning shield */}
      <path className="lm-badge" d="M14 4 H58 L50 60 H6 Z" fill="var(--bg-3)" stroke="url(#lm-g)" strokeWidth="3" strokeLinejoin="round" />
      {/* the gain line */}
      <path className="lm-line" d="M4 38 H60" stroke="var(--neon)" strokeWidth="4" strokeLinecap="round" pathLength={1} />
      {/* the ball, bursting over the line */}
      <g className="lm-ball" transform="rotate(-35 32 28)">
        <ellipse cx="32" cy="28" rx="15" ry="9.5" fill="var(--text)" />
        <path d="M20 28 Q32 21 44 28" stroke="var(--bg)" strokeWidth="2" fill="none" />
        <path d="M27 24.2v3.2M31 23.4v3.2M35 23.6v3.2" stroke="var(--bg)" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      {/* speed streaks */}
      <path className="lm-speed" d="M10 20 H20 M8 27 H16" stroke="var(--neon)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function GameLogo({ size = 34, animated = false, edition = false, className = '' }: { size?: number; animated?: boolean; edition?: boolean; className?: string }) {
  const [a, b] = nameParts();
  return (
    <div className={`glogo ${animated ? 'anim' : ''} ${className}`} style={{ '--lsz': `${size}px` } as React.CSSProperties} role="img" aria-label={BRAND.name}>
      <LogoMark size={size * 1.25} animated={animated} />
      <span className="glogo-word">
        <span className="glogo-name">
          <b className="a">{a}</b>
          <b className="b">{b}</b>
        </span>
        {edition && <small className="glogo-ed">{BRAND.edition}</small>}
      </span>
    </div>
  );
}
