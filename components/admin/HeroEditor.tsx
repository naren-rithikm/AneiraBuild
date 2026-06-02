'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ImageUploader from './ImageUploader';
import { saveHeroAction } from '@/actions/admin';
import type { CmsHero } from '@/lib/cms/types';

export default function HeroEditor({ initial }: { initial: CmsHero }) {
  const router = useRouter();
  const [h, setH] = useState<CmsHero>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (patch: Partial<CmsHero>) => {
    setH((prev) => ({ ...prev, ...patch }));
    setSaved(false);
  };

  const save = async () => {
    setBusy(true);
    await saveHeroAction({ ...h, titleLines: h.titleLines.filter((l) => l.trim()) });
    setBusy(false);
    setSaved(true);
    router.refresh();
  };

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Hero Banner</h1>
          <p>The first thing visitors see on the homepage.</p>
        </div>
      </div>

      <div className="adm-panel">
        <div className="adm-field">
          <label>Eyebrow label</label>
          <input value={h.label} onChange={(e) => set({ label: e.target.value })} />
        </div>
        <div className="adm-field">
          <label>Headline (one line per row)</label>
          <textarea
            value={h.titleLines.join('\n')}
            onChange={(e) => set({ titleLines: e.target.value.split('\n') })}
          />
          <div className="adm-cover-hint">
            Wrap a word in <code>&lt;em&gt;…&lt;/em&gt;</code> to italicise it in gold,
            e.g. <code>A &lt;em&gt;quiet&lt;/em&gt;</code>.
          </div>
        </div>
        <div className="adm-row">
          <div className="adm-field">
            <label>Primary button text</label>
            <input value={h.primaryCtaText} onChange={(e) => set({ primaryCtaText: e.target.value })} />
          </div>
          <div className="adm-field">
            <label>Primary button link</label>
            <input value={h.primaryCtaHref} onChange={(e) => set({ primaryCtaHref: e.target.value })} />
          </div>
        </div>
        <div className="adm-row">
          <div className="adm-field">
            <label>Secondary button text</label>
            <input value={h.secondaryCtaText} onChange={(e) => set({ secondaryCtaText: e.target.value })} />
          </div>
          <div className="adm-field">
            <label>Secondary button link</label>
            <input value={h.secondaryCtaHref} onChange={(e) => set({ secondaryCtaHref: e.target.value })} />
          </div>
        </div>
        <div className="adm-field">
          <label>Background image (leave empty for the default)</label>
          <ImageUploader
            value={h.backgroundImage ? [h.backgroundImage] : []}
            onChange={(next) => set({ backgroundImage: next[0] ?? '' })}
            prefix="hero-bg"
            single
          />
        </div>
      </div>

      <div className="adm-bar">
        <button className="adm-btn" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save banner'}
        </button>
        {saved && <span className="adm-msg ok">Saved — refresh the homepage to see it.</span>}
      </div>
    </>
  );
}
