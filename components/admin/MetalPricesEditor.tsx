'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveMetalPricesAction } from '@/actions/admin';
import type { CmsMetalPrices } from '@/lib/cms/types';

type Form = Omit<CmsMetalPrices, 'updatedAt'>;

export default function MetalPricesEditor({ initial }: { initial: Form }) {
  const router = useRouter();
  const [f, setF] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const num = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF((p) => ({ ...p, [k]: Number(e.target.value) || 0 }));
    setSaved(false);
  };

  const save = async () => {
    setBusy(true);
    await saveMetalPricesAction(f);
    setBusy(false);
    setSaved(true);
    router.refresh();
  };

  return (
    <>
      <div className="adm-head">
        <div><h1>Gold / Silver Rates</h1><p>Today’s metal rates (₹ per gram) and the public rate bar.</p></div>
      </div>

      <div className="adm-panel">
        <div className="adm-row">
          <div className="adm-field"><label>Gold 24K (₹/g)</label><input type="number" value={f.gold24} onChange={num('gold24')} /></div>
          <div className="adm-field"><label>Gold 22K (₹/g)</label><input type="number" value={f.gold22} onChange={num('gold22')} /></div>
        </div>
        <div className="adm-row">
          <div className="adm-field"><label>Gold 18K (₹/g)</label><input type="number" value={f.gold18} onChange={num('gold18')} /></div>
          <div className="adm-field"><label>Silver (₹/g)</label><input type="number" value={f.silver} onChange={num('silver')} /></div>
        </div>
        <div className="adm-field adm-checkbox">
          <input id="show" type="checkbox" checked={f.show} onChange={(e) => { setF((p) => ({ ...p, show: e.target.checked })); setSaved(false); }} />
          <label htmlFor="show">Show the rate bar at the top of every page</label>
        </div>
      </div>

      <div className="adm-bar">
        <button className="adm-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save rates'}</button>
        {saved && <span className="adm-msg ok">Saved.</span>}
      </div>
    </>
  );
}
