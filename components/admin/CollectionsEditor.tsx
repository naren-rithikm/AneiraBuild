'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ImageUploader from './ImageUploader';
import { saveCollectionsAction } from '@/actions/admin';
import type { CmsCollectionCard } from '@/lib/cms/types';

export default function CollectionsEditor({ initial }: { initial: CmsCollectionCard[] }) {
  const router = useRouter();
  const [items, setItems] = useState<CmsCollectionCard[]>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (i: number, patch: Partial<CmsCollectionCard>) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
    setSaved(false);
  };

  const save = async () => {
    setBusy(true);
    await saveCollectionsAction(items);
    setBusy(false);
    setSaved(true);
    router.refresh();
  };

  return (
    <>
      <div className="adm-head">
        <div><h1>Collections</h1><p>The four collection cards on the homepage.</p></div>
      </div>

      {items.map((it, i) => (
        <div className="adm-panel" key={it.key}>
          <div className="adm-row">
            <div className="adm-field" style={{ flex: 'none' }}>
              <label>Image</label>
              <ImageUploader value={it.image ? [it.image] : []} onChange={(n) => set(i, { image: n[0] ?? '' })} prefix={`collection-${it.key}`} single />
            </div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <div className="adm-row">
                <div className="adm-field"><label>Eyebrow</label><input value={it.eyebrow} onChange={(e) => set(i, { eyebrow: e.target.value })} placeholder="No. 01" /></div>
                <div className="adm-field"><label>CTA text</label><input value={it.ctaText} onChange={(e) => set(i, { ctaText: e.target.value })} placeholder="Shop Everyday" /></div>
              </div>
              <div className="adm-field">
                <label>Title (HTML — wrap a word in &lt;em&gt; for gold italics)</label>
                <input value={it.titleHtml} onChange={(e) => set(i, { titleHtml: e.target.value })} placeholder="<em>Everyday</em> Gold" />
              </div>
              <div className="adm-field"><label>Link</label><input value={it.href} onChange={(e) => set(i, { href: e.target.value })} /></div>
            </div>
          </div>
        </div>
      ))}

      <div className="adm-bar">
        <button className="adm-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save collections'}</button>
        {saved && <span className="adm-msg ok">Saved.</span>}
      </div>
    </>
  );
}
