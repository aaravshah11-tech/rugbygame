import { useEffect, useRef, useState } from 'react';

/**
 * Dev-only performance overlay (?debug): FPS, frame-time graph, draw calls, triangles, JS heap,
 * active players, and for live matches ping, jitter, packet loss, snapshot buffer, tick and role.
 */
export function DebugOverlay() {
  const graph = useRef<HTMLCanvasElement>(null);
  const [txt, setTxt] = useState<string[]>([]);
  useEffect(() => {
    const times: number[] = [];
    let last = performance.now();
    let raf = 0;
    let frames = 0;
    let acc = 0;
    let worst = 0;
    const loop = (t: number) => {
      const dt = t - last;
      last = t;
      times.push(dt);
      if (times.length > 120) times.shift();
      frames++;
      acc += dt;
      worst = Math.max(worst, dt);
      raf = requestAnimationFrame(loop);
      const g = graph.current?.getContext('2d');
      if (g) {
        g.clearRect(0, 0, 120, 40);
        g.fillStyle = 'rgba(255,255,255,0.15)';
        g.fillRect(0, 40 - 16.7 * 1.2, 120, 1); // 60 fps line
        times.forEach((v, i) => {
          g.fillStyle = v > 34 ? '#ff5a6e' : v > 18 ? '#eb8f48' : '#7de3a8';
          const h = Math.min(40, v * 1.2);
          g.fillRect(i, 40 - h, 1, h);
        });
      }
    };
    raf = requestAnimationFrame(loop);
    const iv = setInterval(() => {
      const w = window as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      const fps = acc ? Math.round((frames * 1000) / acc) : 0;
      const lines = [`FPS ${fps}  worst ${worst.toFixed(0)}ms`];
      frames = 0;
      acc = 0;
      worst = 0;
      const eng = w.__engine;
      if (eng?.renderer) {
        const r = eng.renderer.info.render;
        lines.push(`draws ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k`);
        lines.push(`players ${eng.players.filter((p: { state: string }) => p.state !== 'off').length}  phase ${eng.phase}`);
      }
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (mem) lines.push(`heap ${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB`);
      const live = w.__live;
      if (live && live.view?.status !== 'ended') {
        const l = live.link;
        const lossPct = live.dbg.got + live.dbg.lost ? ((live.dbg.lost / (live.dbg.got + live.dbg.lost)) * 100).toFixed(1) : '0';
        lines.push(`${live.role} · ${l.transport}  ping ${Math.round(l.rtt)}  jit ${Math.round(l.jitter)}`);
        lines.push(`loss ${lossPct}%  buf ${live.dbg.buffer}  tick ${live.dbg.tick}`);
      }
      setTxt(lines);
    }, 250);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(iv);
    };
  }, []);
  return (
    <div className="debug-ov" aria-hidden>
      <canvas ref={graph} width={120} height={40} />
      {txt.map((t, i) => (
        <div key={i}>{t}</div>
      ))}
    </div>
  );
}
