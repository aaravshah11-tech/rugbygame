import { useEffect, useRef, useState } from 'react';
import type { Go } from '../App';
import { TopBar } from '../ui/common';
import { audio } from '../util/audio';
import { KitPreviewScene } from '../game/view/kitPreview';
import { nationById } from '../data/nations';
import { getProfile } from '../state/store';
import { equip, equipped, equippedKit, ITEMS, RARITY_COLOR, seen, SLOTS, sourceText, useLocker, type Slot } from '../state/locker';
import { markTried } from '../state/whatsNew';
import { publishLook } from '../online/look';

/** The Locker: equip boots, headgear, kits, celebrations… previewed on a rotating player. */
export function Locker({ go }: { go: Go }) {
  const lk = useLocker();
  const [slot, setSlot] = useState<Slot>('kit');
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<KitPreviewScene | null>(null);
  markTried('locker');
  useEffect(() => {
    if (document.documentElement.dataset.gfx === 'low') return;
    const s = new KitPreviewScene(host.current!);
    scene.current = s;
    return () => s.dispose();
  }, []);
  const kit = equippedKit() ?? nationById(getProfile().lastQuick?.home ?? 'ENG').kit;
  useEffect(() => {
    void scene.current?.showKit(kit, '#eb8f48');
  }, [JSON.stringify(kit)]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = ITEMS.filter((i) => i.slot === slot);
  useEffect(() => () => seen(items.map((i) => i.id)), [slot]); // eslint-disable-line react-hooks/exhaustive-deps
  const owned = ITEMS.filter((i) => lk.owned.includes(i.id)).length;
  return (
    <div className="screen locker-screen">
      <TopBar title="The" accent="Locker" onBack={() => go({ name: 'menu' })} right={<span className="muted">{owned}/{ITEMS.length} collected</span>} />
      <div className="lk-body">
        <div className="lk-preview">
          <div ref={host} className="lk-3d" />
          <div className="lk-worn">
            {SLOTS.map((s) => {
              const e = equipped(s.id);
              return (
                <span key={s.id} style={{ borderColor: RARITY_COLOR[e.rarity] }} title={s.name}>
                  <small>{s.name}</small> {e.name}
                </span>
              );
            })}
          </div>
          <div className="lk-banner" style={{ background: equipped('banner').v }}>
            <b>Your banner</b>
            <span className={`lk-frame fr-${equipped('frame').v || 'none'}`}>card frame</span>
          </div>
        </div>
        <div className="lk-side">
          <div className="lk-tabs">
            {SLOTS.map((s) => (
              <button key={s.id} className={slot === s.id ? 'on' : ''} onClick={() => (audio.click(), setSlot(s.id))}>
                {s.name}
                {ITEMS.some((i) => i.slot === s.id && lk.fresh.includes(i.id)) && <i className="lk-dot" />}
              </button>
            ))}
          </div>
          <div className="lk-grid">
            {items.map((it) => {
              const have = lk.owned.includes(it.id);
              const on = equipped(slot).id === it.id;
              const swatch = it.kit?.primary ?? (it.v && it.v.startsWith('#') ? it.v : it.v?.startsWith('linear') ? undefined : undefined);
              return (
                <button
                  key={it.id}
                  className={`lk-item ${have ? '' : 'locked'} ${on ? 'on' : ''}`}
                  style={{ '--rc': RARITY_COLOR[it.rarity], background: it.slot === 'banner' && it.v ? it.v : undefined } as React.CSSProperties}
                  disabled={!have}
                  onClick={() => {
                    audio.click();
                    equip(it.id);
                    void publishLook();
                  }}
                >
                  {lk.fresh.includes(it.id) && <em className="lk-new">NEW</em>}
                  {swatch && <i className="lk-swatch" style={{ background: it.kit ? `linear-gradient(135deg, ${it.kit.primary} 55%, ${it.kit.secondary} 55%)` : swatch }} />}
                  <b>{it.name}</b>
                  <small style={{ color: RARITY_COLOR[it.rarity] }}>{it.rarity}</small>
                  <small>{have ? (on ? 'Equipped' : 'Tap to equip') : `🔒 ${sourceText(it.src)}`}</small>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
