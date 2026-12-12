import { BRAND, brandName } from '../../brand';
import { useEffect } from 'react';
import { audio } from '../../util/audio';
import { haptic } from '../../util/haptics';

let played = false;
export const introPlayed = () => played;

/**
 * Entering Try Line Online: a quick glitch, through the tunnel into the dark, the lights come
 * on and the title assembles. Under 2.5 s, tap to skip, once per session.
 */
export function OnlineIntro({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    played = true;
    audio.whoosh(0.9);
    audio.bass(1.15);
    const h = setTimeout(() => haptic('bighit'), 1150);
    const t = setTimeout(onDone, 2300);
    return () => {
      clearTimeout(h);
      clearTimeout(t);
    };
  }, [onDone]);
  const word = `${BRAND.name} ONLINE`.split('');
  return (
    <div className="ow-intro" onPointerDown={onDone} role="button" aria-label="Skip">
      <div className="ow-tunnel" aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <i key={i} style={{ animationDelay: `${i * 0.09}s` }} />
        ))}
      </div>
      <div className="ow-floor" aria-hidden />
      <div className="ow-title" aria-label={`${brandName()} Online`}>
        {word.map((ch, i) => (
          <span
            key={i}
            style={
              {
                '--dx': `${((i * 37) % 9) * 14 - 60}px`,
                '--dy': `${((i * 53) % 7) * 12 - 40}px`,
                animationDelay: `${1.05 + i * 0.025}s`,
              } as React.CSSProperties
            }
          >
            {ch === ' ' ? ' ' : ch}
          </span>
        ))}
      </div>
      <small className="ow-skip">Tap to skip</small>
    </div>
  );
}
