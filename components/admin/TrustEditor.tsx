'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveTrustAction } from '@/actions/admin';
import type { CmsTrustItem } from '@/lib/cms/types';

export default function TrustEditor({ initial }: { initial: CmsTrustItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState<CmsTrustItem[]>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (i: number, patch: Partial<CmsTrustItem>) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
    setSaved(false);
  };
  const add = () =>
    setItems((prev) => [...prev, { id: `trust-${Date.now().toString(36)}`, title: '', body: '' }]);
  const remove = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const save = async () => {
    setBusy(true);
    await saveTrustAction(items);
    setBusy(false);
    setSaved(true);
    router.refresh();
  };

  return (
    <>
      <div className="adm-head">
        <div><h1>Trust Strip</h1><p>The “quietly promised” guarantees grid.</p></div>
        <button className="adm-btn adm-btn--ghost" onClick={add}>+ Add item</button>
      </div>

      {items.map((it, i) => (
        <div className="adm-panel" key={it.id}>
          <div className="adm-field"><label>Title</label><input value={it.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="BIS Hallmarked" /></div>
          <div className="adm-field"><label>Body</label><textarea value={it.body} onChange={(e) => set(i, { body: e.target.value })} /></div>
          <button className="adm-btn adm-btn--danger adm-btn--sm" onClick={() => remove(i)}>Remove</button>
        </div>
      ))}

      <div className="adm-bar">
        <button className="adm-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save trust strip'}</button>
        {saved && <span className="adm-msg ok">Saved.</span>}
      </div>
    </>
  );
}
