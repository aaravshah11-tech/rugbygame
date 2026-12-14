import type { RefSignal } from '../game/types';
import type { ReactElement } from 'react';

/**
 * The referee's arm signals, drawn as a little stick figure (original art): penalty = arm up at
 * an angle towards the team awarded it, advantage = arm straight out, try = arm straight up,
 * knock-on = hand tapping the head, forward pass = a flat pass motion, scrum = arm out low,
 * cards = the card held up, TMO = drawing a box in the air, use it / release = a beckoning arm.
 */
export function RefSignalIcon({ signal }: { signal: RefSignal }) {
  // body
  const body = (
    <g stroke="currentColor" strokeWidth={3} strokeLinecap="round" fill="none">
      <circle cx="24" cy="10" r="5" fill="currentColor" stroke="none" />
      <line x1="24" y1="16" x2="24" y2="32" />
      <line x1="24" y1="32" x2="18" y2="45" />
      <line x1="24" y1="32" x2="30" y2="45" />
    </g>
  );
  let arms: ReactElement;
  let extra: ReactElement | null = null;
  const L = (x2: number, y2: number, x1 = 24, y1 = 19) => <line x1={x1} y1={y1} x2={x2} y2={y2} />;
  switch (signal) {
    case 'penalty':
      arms = <>{L(36, 6)}{L(18, 28)}</>;
      break;
    case 'freekick':
      arms = <>{L(34, 10)}{L(18, 28)}</>;
      break;
    case 'advantage':
      arms = <>{L(40, 20)}{L(18, 28)}</>;
      break;
    case 'try':
      arms = <>{L(24, 1)}{L(18, 28)}</>;
      break;
    case 'knockon':
      arms = <>{L(30, 13)}{L(18, 28)}</>;
      extra = <line x1="30" y1="13" x2="28" y2="6" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />;
      break;
    case 'forward':
      arms = <>{L(38, 22)}{L(10, 22)}</>;
      break;
    case 'scrum':
      arms = <>{L(38, 26)}{L(18, 28)}</>;
      break;
    case 'yellow':
    case 'red':
      arms = <>{L(32, 6)}{L(18, 28)}</>;
      extra = <rect x="30" y="0" width="9" height="12" rx="1.5" fill={signal === 'red' ? '#e0262b' : '#ffd21f'} stroke="none" />;
      break;
    case 'tmo':
      arms = <>{L(36, 8)}{L(12, 8)}</>;
      extra = <rect x="10" y="2" width="28" height="12" fill="none" stroke="currentColor" strokeWidth={1.6} strokeDasharray="3 2" />;
      break;
    case 'useit':
    case 'release':
    default:
      arms = <>{L(36, 16)}{L(18, 28)}</>;
      extra = <path d="M36 16 q4 -2 3 -7" stroke="currentColor" strokeWidth={2.4} fill="none" strokeLinecap="round" />;
  }
  return (
    <svg className="ref-icon" viewBox="0 0 48 48" width="40" height="40" aria-hidden>
      {body}
      <g stroke="currentColor" strokeWidth={3} strokeLinecap="round">{arms}</g>
      {extra}
    </svg>
  );
}
