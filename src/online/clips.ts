/**
 * Try clips. The match keeps the last 10 seconds of play (positions of every player and the
 * ball, the same data the replays use). "Save clip" plays that back as a replay and records the
 * canvas with MediaRecorder, adding the score bug and a TRY LINE watermark. MP4 where the
 * browser can (iPhone Safari), WebM otherwise. Clips are kept on the phone (IndexedDB).
 */
import type { MatchEngine } from '../game/engine';
import { bump } from './achievements';

export interface Clip {
  id: string;
  at: number;
  title: string;
  mime: string;
  blob: Blob;
}

/** best format this browser can record: iOS wants mp4 */
export function clipMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) if (MediaRecorder.isTypeSupported(m)) return m;
  return null;
}
export const clipsSupported = () => !!clipMime() && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;

/**
 * Record a clip from the engine's last-try buffer (or the last 10 seconds). Plays the replay
 * on screen while it records; resolves with the clip when it's done.
 */
export function recordClip(eng: MatchEngine, info: { home: string; away: string; score: string; title: string }): Promise<Clip | null> {
  const frames = eng.lastTryClip ?? eng.history.slice(-300);
  const mime = clipMime();
  if (!mime || frames.length < 12 || eng.replay) return Promise.resolve(null);
  const src = eng.canvas;
  // record at most 960 wide: plenty for a phone and much lighter to encode
  const scale = Math.min(1, 960 / src.width);
  const out = document.createElement('canvas');
  out.width = Math.round((src.width * scale) / 2) * 2;
  out.height = Math.round((src.height * scale) / 2) * 2;
  const g = out.getContext('2d')!;
  const stream = out.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const W = out.width;
  const H = out.height;
  const s = W / 960;
  const draw = () => {
    g.drawImage(src, 0, 0, W, H);
    // score bug, top left
    g.save();
    g.fillStyle = 'rgba(8,12,22,0.85)';
    const bw = 300 * s;
    g.fillRect(16 * s, 14 * s, bw, 40 * s);
    g.fillStyle = '#c6ff1a';
    g.fillRect(16 * s, 14 * s, 6 * s, 40 * s);
    g.font = `900 ${22 * s}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.fillText(`${info.home}  ${info.score}  ${info.away}`, 32 * s, 34 * s);
    // watermark, bottom right
    g.font = `italic 900 ${34 * s}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    g.textAlign = 'right';
    g.globalAlpha = 0.85;
    g.fillStyle = '#ffffff';
    g.fillText('TRY', W - 92 * s, H - 30 * s);
    g.fillStyle = '#c6ff1a';
    g.fillText('LINE', W - 18 * s, H - 30 * s);
    g.restore();
  };
  return new Promise((resolve) => {
    let finished = false;
    const end = () => {
      if (finished) return;
      finished = true;
      eng.afterRender = null;
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: mime.split(';')[0] });
        if (!blob.size) return resolve(null);
        const clip: Clip = { id: `${Date.now()}`, at: Date.now(), title: info.title, mime: mime.split(';')[0], blob };
        void saveClip(clip).then(() => {
          bump('clips');
          resolve(clip);
        });
      };
      rec.stop();
    };
    eng.afterRender = draw;
    rec.start(250);
    eng.startReplay(frames, end);
    // safety: never record more than 15 seconds
    setTimeout(end, 15000);
  });
}

// ---------------------------------------------------------------- gallery (IndexedDB)
const DB = 'tryline-clips';
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function saveClip(c: Clip) {
  const d = await db();
  await new Promise<void>((res, rej) => {
    const tx = d.transaction('clips', 'readwrite');
    tx.objectStore('clips').put(c);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  // keep the newest 12
  const all = await listClips();
  for (const old of all.slice(12)) await deleteClip(old.id);
}
export async function listClips(): Promise<Clip[]> {
  try {
    const d = await db();
    return await new Promise((res) => {
      const r = d.transaction('clips').objectStore('clips').getAll();
      r.onsuccess = () => res(((r.result as Clip[]) ?? []).sort((a, b) => b.at - a.at));
      r.onerror = () => res([]);
    });
  } catch {
    return [];
  }
}
export async function deleteClip(id: string) {
  const d = await db();
  await new Promise<void>((res) => {
    const tx = d.transaction('clips', 'readwrite');
    tx.objectStore('clips').delete(id);
    tx.oncomplete = () => res();
  });
}

/** iOS share sheet (Messages, WhatsApp, Save Video to Photos); falls back to a download */
export async function shareClip(c: Clip): Promise<'shared' | 'downloaded'> {
  const ext = c.mime.includes('mp4') ? 'mp4' : 'webm';
  const file = new File([c.blob], `try-line-${c.id}.${ext}`, { type: c.mime });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: c.title });
      return 'shared';
    }
  } catch {
    /* cancelled */
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
