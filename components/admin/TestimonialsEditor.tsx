'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ImageUploader from './ImageUploader';
import { saveTestimonialsAction } from '@/actions/admin';
import type { CmsTestimonial } from '@/lib/cms/types';

export default function TestimonialsEditor({ initial }: { initial: CmsTestimonial[] }) {
  const router = useRouter();
  const [items, setItems] = useState<CmsTestimonial[]>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (i: number, patch: Partial<CmsTestimonial>) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
    setSaved(false);
  };
  const add = () =>
    setItems((prev) => [
      ...prev,
      { id: `t-${Date.now().toString(36)}`, quote: '', name: '', context: '', avatar: '' }
    ]);
  const remove = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const save = async () => {
    setBusy(true);
    await saveTestimonialsAction(items);
    setBusy(false);
    setSaved(true);
    router.refresh();
  };

  return (
    <>
      <div className="adm-head">
        <div><h1>Testimonials</h1><p>Customer reviews shown on the homepage.</p></div>
        <button className="adm-btn adm-btn--ghost" onClick={add}>+ Add review</button>
      </div>

      {items.map((it, i) => (
        <div className="adm-panel" key={it.id}>
          <div className="adm-row">
            <div className="adm-field" style={{ flex: 'none' }}>
              <label>Avatar</label>
              <ImageUploader value={it.avatar ? [it.avatar] : []} onChange={(n) => set(i, { avatar: n[0] ?? '' })} prefix={`avatar-${i}`} single />
            </div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <div className="adm-field"><label>Quote</label><textarea value={it.quote} onChange={(e) => set(i, { quote: e.target.value })} /></div>
              <div className="adm-row">
                <div className="adm-field"><label>Name</label><input value={it.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Anika R." /></div>
                <div className="adm-field"><label>Context</label><input value={it.context} onChange={(e) => set(i, { context: e.target.value })} placeholder="Bridal Choker · 2024" /></div>
              </div>
              <button className="adm-btn adm-btn--danger adm-btn--sm" onClick={() => remove(i)}>Remove review</button>
            </div>
          </div>
        </div>
      ))}

      <div className="adm-bar">
        <button className="adm-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save testimonials'}</button>
        {saved && <span className="adm-msg ok">Saved.</span>}
      </div>
    </>
  );
}
