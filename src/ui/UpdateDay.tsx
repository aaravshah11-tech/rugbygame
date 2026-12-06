import { useEffect, useRef, useState } from 'react';
import { audio } from '../util/audio';
import { haptic } from '../util/haptics';
import { givePrize, markSpun, SPIN_PRIZES, type SpinPrize } from '../state/missions';
import { claimWelcome, dismissSplash } from '../state/whatsNew';

/** Falling snow over the menu (Christmas). Low graphics: fewer flakes, no canvas when reduce-motion. */
export function SnowOverlay() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    const low = document.documentElement.dataset.gfx === 'low';
    const reduce = document.documentElement.dataset.motion === 'reduce';
    const N = reduce ? 0 : low ? 30 : 80;
    let w = 0;
    let h = 0;
    const size = () => {
      w = c.width = c.clientWidth;
      h = c.height = c.clientHeight;
    };
    size();
    const flakes = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.2, s: 0.02 + Math.random() * 0.05, d: Math.random() * 6 }));
    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.85)';
      for (const f of flakes) {
        f.y += f.s * dt * 3;
        f.x += Math.sin(t / 1000 + f.d) * 0.0004;
        if (f.y > 1) (f.y = -0.02), (f.x = Math.random());
        g.beginPath();
        g.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
        g.fill();
      }
      raf = requestAnimationFrame(loop);
    };
    if (N) raf = requestAnimationFrame(loop);
    addEventListener('resize', size);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', size);
    };
  }, []);
  return <canvas ref={ref} className="snow-ov" aria-hidden />;
}

/** a string of fairy lights along the top of the menu */
export function FairyLights() {
  return (
    <div className="fairy" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <i key={i} style={{ animationDelay: `${(i % 4) * 0.4}s`, background: ['#ff4d5e', '#ffd23f', '#4fd88a', '#5cc8ff'][i % 4] }} />
      ))}
    </div>
  );
}

/** Daily spin: once a day after your first match. */
export function SpinWheel({ onClose }: { onClose: () => void }) {
  const [angle, setAngle] = useState(0);
  const [prize, setPrize] = useState<SpinPrize | null>(null);
  const [spinning, setSpinning] = useState(false);
  const seg = 360 / SPIN_PRIZES.length;
  const spin = () => {
    if (spinning || prize) return;
    setSpinning(true);
    markSpun();
    const i = Math.floor(Math.random() * SPIN_PRIZES.length);
    // land segment i under the pointer at the top
    const target = 360 * 6 + (360 - i * seg - seg / 2);
    setAngle(target);
    audio.whoosh(1.2);
    setTimeout(() => {
      const p = SPIN_PRIZES[i];
      setPrize(p);
      void givePrize(p);
      audio.fanfare();
      haptic('try');
      setSpinning(false);
    }, 3600);
  };
  return (
    <div className="sheet" onClick={() => !spinning && onClose()}>
      <div className="card spin-card" onClick={(e) => e.stopPropagation()}>
        <h2>Daily Spin</h2>
        <div className="spin-wrap">
          <i className="spin-pointer" />
          <div className="spin-wheel" style={{ transform: `rotate(${angle}deg)` }}>
            {SPIN_PRIZES.map((p, i) => (
              <span key={i} style={{ transform: `rotate(${i * seg + seg / 2}deg) translateY(-38%)` }}>
                <b>{p.icon}</b>
                <small>{p.label}</small>
              </span>
            ))}
          </div>
        </div>
        {prize ? (
          <>
            <p className="spin-won">
              You won <b>{prize.label}</b>!
            </p>
            <button className="btn primary" onClick={onClose}>
              Collect
            </button>
          </>
        ) : (
          <button className="btn primary" disabled={spinning} onClick={spin}>
            {spinning ? 'Spinning…' : 'SPIN'}
          </button>
        )}
      </div>
    </div>
  );
}

const SLIDES = [
  { img: 'rumble', title: 'Rugby Rumble', sub: 'Arcade rugby: MEGA HITs, ON FIRE, power-ups, big heads' },
  { img: 'blitz', title: 'Blitz', sub: '90-second 7-a-side matches. Golden try if it is level. Play again instantly' },
  { img: 'chaos', title: 'Chaos', sub: 'Ice pitch, low gravity, all props, fog, mirror… one random twist per match' },
  { img: 'xmas', title: 'Christmas Event', sub: 'Snow pitches, advent calendar, Snowball Kick, Present Run, Christmas Legends' },
  { img: 'locker', title: 'The Locker', sub: 'Kits, boots, scrum caps, celebrations, banners: friends see them online' },
];
/** The first open after Update Day: what's new + a free Welcome Back pack. */
export function WhatsNew({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    audio.slam(0.1);
    const t = setInterval(() => setI((x) => (x + 1) % SLIDES.length), 2600);
    return () => clearInterval(t);
  }, []);
  const s = SLIDES[i];
  return (
    <div className="wn" role="dialog" aria-label="What's new">
      <div className="wn-title">
        UPDATE <span>DAY</span>
      </div>
      <div className="wn-slide" key={i}>
        <img src={`${import.meta.env.BASE_URL}whatsnew/${s.img}.jpg`} alt={s.title} onError={(e) => ((e.currentTarget.style.display = 'none'))} />
        <div>
          <b>{s.title}</b>
          <small>{s.sub}</small>
        </div>
      </div>
      <div className="wn-dots">
        {SLIDES.map((_, k) => (
          <i key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)} />
        ))}
      </div>
      <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
        <button
          className="btn primary"
          onClick={() => {
            audio.coin();
            void claimWelcome().then(onClose);
          }}
        >
          Claim Welcome Back pack
        </button>
        <button className="btn ghost" onClick={() => (dismissSplash(), onClose())}>
          Later
        </button>
      </div>
    </div>
  );
}

/** "Unlocked: …" toasts for cosmetics (any screen). */
export function UnlockToasts() {
  const [list, setList] = useState<{ id: number; title: string; sub: string; color: string }[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { title: string; sub: string; color: string };
      const id = ++n;
      setList((l) => [...l.slice(-2), { id, ...d }]);
      audio.coin();
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3200);
    };
    addEventListener('tl-unlock', on);
    return () => removeEventListener('tl-unlock', on);
  }, []);
  return (
    <div className="unlock-toasts" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="unlock-toast" style={{ borderColor: t.color }}>
          <small style={{ color: t.color }}>UNLOCKED · {t.sub}</small>
          <b>{t.title}</b>
        </div>
      ))}
    </div>
  );
}
