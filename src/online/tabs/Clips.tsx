import { useEffect, useState } from 'react';
import { deleteClip, listClips, shareClip, type Clip } from '../clips';

/** Your saved try clips: watch, share (iOS share sheet / save to Photos), delete. */
export function ClipGallery() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const reload = () => listClips().then(setClips);
  useEffect(() => void reload(), []);
  useEffect(() => {
    const u = Object.fromEntries(clips.map((c) => [c.id, URL.createObjectURL(c.blob)]));
    setUrls(u);
    return () => Object.values(u).forEach((x) => URL.revokeObjectURL(x));
  }, [clips]);
  if (!clips.length) return <p className="ut-muted">No clips yet. Score a try, then tap "Save clip".</p>;
  return (
    <div className="on-grid2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
      {clips.map((c) => (
        <div key={c.id} className="on-clip">
          <video src={urls[c.id]} controls playsInline muted preload="metadata" />
          <div className="ut-row" style={{ padding: 6, gap: 6, justifyContent: 'space-between' }}>
            <small>{c.title}</small>
            <span className="ut-row" style={{ gap: 4 }}>
              <button className="ut-btn small primary" onClick={() => void shareClip(c)}>
                Share
              </button>
              <button className="ut-btn small" aria-label="Delete clip" onClick={() => void deleteClip(c.id).then(reload)}>
                ✕
              </button>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
