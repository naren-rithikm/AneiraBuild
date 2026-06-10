'use client';

import { useState } from 'react';
import { saveEditsAction } from '@/actions/admin';
import MediaPicker from './MediaPicker';
import type { CmsEdit } from '@/lib/cms/types';

function blankEdit(): CmsEdit {
  return {
    id: 'e' + Math.random().toString(36).slice(2, 8),
    slug: '',
    title: '',
    eyebrow: '',
    heroImage: '',
    body: '',
    pieces: [],
    validFrom: null,
    validUntil: null,
    enabled: true,
  };
}

export default function EditsEditor({ initial }: { initial: CmsEdit[] }) {
  const [items, setItems] = useState<CmsEdit[]>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);

  const update = (i: number, patch: Partial<CmsEdit>) =>
    setItems((p) => p.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => {
    setPickerIndex(null);
    setItems((p) => p.filter((_, idx) => idx !== i));
  };
  const add = () => setItems((p) => [...p, blankEdit()]);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveEditsAction(items);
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
        <h1>Editorial Edits</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn-ghost" onClick={add} type="button">
            + Add edit
          </button>
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        Short-form merchandising stories. Each links to a hero image + a curated
        list of product handles. The date window lets you schedule seasonal pieces.
      </p>

      {items.length === 0 && (
        <div className="adm-empty">
          <p>No edits yet.</p>
          <button className="adm-btn" onClick={add} type="button">
            + Add your first edit
          </button>
        </div>
      )}

      <div className="adm-grid">
        {items.map((e, i) => (
          <article key={e.id + ':' + i} className="adm-card">
            <header className="adm-card-head">
              <strong>{e.title || e.slug || 'New edit'}</strong>
              <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={e.enabled}
                  onChange={(ev) => update(i, { enabled: ev.target.checked })}
                />
                Enabled
              </label>
            </header>

            <div className="adm-row">
              <label>
                Slug
                <input
                  type="text"
                  value={e.slug}
                  onChange={(ev) => update(i, { slug: ev.target.value })}
                  placeholder="monsoon-2026"
                />
              </label>
              <label>
                Title
                <input
                  type="text"
                  value={e.title}
                  onChange={(ev) => update(i, { title: ev.target.value })}
                  placeholder="Monsoon, in gold."
                />
              </label>
            </div>

            <label>
              Eyebrow
              <input
                type="text"
                value={e.eyebrow}
                onChange={(ev) => update(i, { eyebrow: ev.target.value })}
                placeholder="NEW · Capsule No. 03"
              />
            </label>

            <div>
              <span className="adm-field-label">Hero image</span>
              <div className="adm-image-row">
                {e.heroImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={e.heroImage} alt="" className="adm-image-thumb" />
                )}
                <button
                  type="button"
                  className="adm-btn-ghost"
                  onClick={() => setPickerIndex(i)}
                >
                  {e.heroImage ? 'Change image' : 'Choose from library'}
                </button>
                {e.heroImage && (
                  <button
                    type="button"
                    className="adm-btn-ghost"
                    onClick={() => update(i, { heroImage: '' })}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <label>
              Body (HTML)
              <textarea
                rows={6}
                value={e.body}
                onChange={(ev) => update(i, { body: ev.target.value })}
                placeholder="<p>The monsoon brings a softness to gold…</p>"
              />
            </label>

            <label>
              Product handles (one per line)
              <textarea
                rows={3}
                value={e.pieces.join('\n')}
                onChange={(ev) =>
                  update(i, {
                    pieces: ev.target.value
                      .split(/\r?\n/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="bridal-stack-trio&#10;classic-band"
              />
            </label>

            <div className="adm-row">
              <label>
                Valid from
                <input
                  type="datetime-local"
                  value={
                    e.validFrom
                      ? new Date(e.validFrom).toISOString().slice(0, 16)
                      : ''
                  }
                  onChange={(ev) =>
                    update(i, {
                      validFrom: ev.target.value
                        ? new Date(ev.target.value).toISOString()
                        : null,
                    })
                  }
                />
              </label>
              <label>
                Valid until
                <input
                  type="datetime-local"
                  value={
                    e.validUntil
                      ? new Date(e.validUntil).toISOString().slice(0, 16)
                      : ''
                  }
                  onChange={(ev) =>
                    update(i, {
                      validUntil: ev.target.value
                        ? new Date(ev.target.value).toISOString()
                        : null,
                    })
                  }
                />
              </label>
            </div>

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
            update(pickerIndex, { heroImage: url });
            setPickerIndex(null);
          }}
          onClose={() => setPickerIndex(null)}
          prefix="edit"
        />
      )}
    </div>
  );
}
