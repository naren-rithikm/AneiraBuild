'use client';

import { useState } from 'react';
import { saveCareAction } from '@/actions/admin';
import MediaPicker from './MediaPicker';
import type { CmsCareTopic, CmsCareSlug } from '@/lib/cms/types';

const CARE_SLUGS: CmsCareSlug[] = ['gold', 'silver', 'lab-grown', 'pearls', 'hallmark'];

function blankTopic(): CmsCareTopic {
  return {
    id: 'c' + Math.random().toString(36).slice(2, 8),
    slug: 'gold',
    title: '',
    excerpt: '',
    bodyHtml: '',
    image: '',
  };
}

export default function CareEditor({ initial }: { initial: CmsCareTopic[] }) {
  const [items, setItems] = useState<CmsCareTopic[]>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);

  const update = (i: number, patch: Partial<CmsCareTopic>) =>
    setItems((p) => p.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => {
    setPickerIndex(null);
    setItems((p) => p.filter((_, idx) => idx !== i));
  };
  const add = () => setItems((p) => [...p, blankTopic()]);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveCareAction(items);
      setMsg('Saved.');
    } catch (err) {
      setMsg('Save failed: ' + (err instanceof Error ? err.message : 'unknown'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>Care guides</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn-ghost" onClick={add} type="button">
            + Add topic
          </button>
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        How-to-care content surfaced on the /care landing page. Each topic is keyed
        by its slug — gold, silver, lab-grown, pearls, hallmark.
      </p>

      {items.length === 0 && (
        <div className="adm-empty">
          <p>No care topics yet.</p>
          <button className="adm-btn" onClick={add} type="button">
            + Add your first topic
          </button>
        </div>
      )}

      <div className="adm-grid">
        {items.map((c, i) => (
          <article key={c.id} className="adm-card">
            <header className="adm-card-head">
              <strong>{c.title || c.slug || 'New topic'}</strong>
            </header>

            <div className="adm-row">
              <label>
                Slug
                <select
                  value={c.slug}
                  onChange={(ev) => update(i, { slug: ev.target.value as CmsCareSlug })}
                >
                  {CARE_SLUGS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Title
                <input
                  type="text"
                  value={c.title}
                  onChange={(ev) => update(i, { title: ev.target.value })}
                  placeholder="Caring for gold"
                />
              </label>
            </div>

            <label>
              Excerpt
              <textarea
                rows={2}
                value={c.excerpt}
                onChange={(ev) => update(i, { excerpt: ev.target.value })}
                placeholder="A quiet routine keeps gold radiant for generations."
              />
            </label>

            <div>
              <span className="adm-field-label">Image</span>
              <div className="adm-image-row">
                {c.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image} alt="" className="adm-image-thumb" />
                )}
                <button
                  type="button"
                  className="adm-btn-ghost"
                  onClick={() => setPickerIndex(i)}
                >
                  {c.image ? 'Change image' : 'Choose from library'}
                </button>
                {c.image && (
                  <button
                    type="button"
                    className="adm-btn-ghost"
                    onClick={() => update(i, { image: '' })}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <label>
              Body (HTML)
              <textarea
                rows={8}
                value={c.bodyHtml}
                onChange={(ev) => update(i, { bodyHtml: ev.target.value })}
                placeholder="<p>Wipe with a soft lint-free cloth after wear…</p>"
              />
            </label>

            <div className="adm-card-foot">
              <button
                type="button"
                className="adm-btn-danger"
                onClick={() => remove(i)}
              >
                Remove
              </button>
            </div>
          </article>
        ))}
      </div>

      {pickerIndex !== null && (
        <MediaPicker
          onPick={(url) => {
            update(pickerIndex, { image: url });
            setPickerIndex(null);
          }}
          onClose={() => setPickerIndex(null)}
          prefix="care"
        />
      )}
    </div>
  );
}
