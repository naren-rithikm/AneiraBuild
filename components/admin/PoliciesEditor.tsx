'use client';

import { useState } from 'react';
import { savePoliciesAction } from '@/actions/admin';
import type { CmsPolicy } from '@/lib/cms/types';

export default function PoliciesEditor({ initial }: { initial: CmsPolicy[] }) {
  const [items, setItems] = useState<CmsPolicy[]>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const update = (i: number, patch: Partial<CmsPolicy>) =>
    setItems((p) => p.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await savePoliciesAction(items);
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
        <h1>Policies</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        Legal and commerce policies. Six fixed slots — the storefront renders each
        at its dedicated URL (e.g. <code>/policies/privacy</code>). Edit the body
        HTML and last-updated label; the slug + title are structural.
      </p>

      <div className="adm-grid">
        {items.map((p, i) => (
          <article key={p.slug} className="adm-card">
            <header className="adm-card-head">
              <strong>
                <h3 style={{ margin: 0, font: 'inherit' }}>{p.title}</h3>
              </strong>
              <span className="adm-hint" style={{ margin: 0 }}>
                /policies/{p.slug}
              </span>
            </header>

            <label>
              Last updated
              <input
                type="text"
                value={p.lastUpdated}
                onChange={(ev) => update(i, { lastUpdated: ev.target.value })}
                placeholder="2026-05-01"
              />
            </label>

            <label>
              Body (HTML)
              <textarea
                rows={10}
                value={p.bodyHtml}
                onChange={(ev) => update(i, { bodyHtml: ev.target.value })}
                placeholder="<p>We collect minimal information to fulfill your order…</p>"
              />
            </label>
          </article>
        ))}
      </div>
    </div>
  );
}
