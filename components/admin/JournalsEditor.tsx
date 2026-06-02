'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ImageUploader from './ImageUploader';
import { saveJournalsAction } from '@/actions/admin';
import type { CmsJournal } from '@/lib/cms/types';

export default function JournalsEditor({ initial }: { initial: CmsJournal[] }) {
  const router = useRouter();
  const [items, setItems] = useState<CmsJournal[]>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (i: number, patch: Partial<CmsJournal>) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
    setSaved(false);
  };
  const add = () =>
    setItems((prev) => [
      ...prev,
      { id: `post-${Date.now().toString(36)}`, tag: '', read: '', image: '', title: '', excerpt: '' }
    ]);
  const remove = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const save = async () => {
    setBusy(true);
    await saveJournalsAction(items);
    setBusy(false);
    setSaved(true);
    router.refresh();
  };

  return (
    <>
      <div className="adm-head">
        <div><h1>Journal</h1><p>Story posts on the homepage Journal section.</p></div>
        <button className="adm-btn adm-btn--ghost" onClick={add}>+ Add post</button>
      </div>

      {items.map((it, i) => (
        <div className="adm-panel" key={it.id}>
          <div className="adm-row">
            <div className="adm-field" style={{ flex: 'none' }}>
              <label>Image</label>
              <ImageUploader value={it.image ? [it.image] : []} onChange={(n) => set(i, { image: n[0] ?? '' })} prefix={`journal-${i}`} single />
            </div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <div className="adm-row">
                <div className="adm-field"><label>Tag</label><input value={it.tag} onChange={(e) => set(i, { tag: e.target.value })} placeholder="Bridal Guide" /></div>
                <div className="adm-field"><label>Read time</label><input value={it.read} onChange={(e) => set(i, { read: e.target.value })} placeholder="8 min read" /></div>
              </div>
              <div className="adm-field"><label>Title</label><input value={it.title} onChange={(e) => set(i, { title: e.target.value })} /></div>
              <div className="adm-field"><label>Excerpt</label><textarea value={it.excerpt} onChange={(e) => set(i, { excerpt: e.target.value })} /></div>
              <button className="adm-btn adm-btn--danger adm-btn--sm" onClick={() => remove(i)}>Remove post</button>
            </div>
          </div>
        </div>
      ))}

      <div className="adm-bar">
        <button className="adm-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save journal'}</button>
        {saved && <span className="adm-msg ok">Saved.</span>}
      </div>
    </>
  );
}
