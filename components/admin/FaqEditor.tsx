'use client';

import { useState } from 'react';
import { saveFaqAction } from '@/actions/admin';
import type { CmsFaqEntry, CmsFaqCategory } from '@/lib/cms/types';

const CATEGORIES: { value: CmsFaqCategory; label: string }[] = [
  { value: 'bridal', label: 'Bridal' },
  { value: 'lab-grown', label: 'Lab-grown' },
  { value: 'sizing', label: 'Sizing' },
  { value: 'care', label: 'Care' },
  { value: 'shipping', label: 'Shipping' },
  { value: 'returns', label: 'Returns' },
  { value: 'custom', label: 'Custom' },
];

function blankEntry(order: number): CmsFaqEntry {
  return {
    id: 'q' + Math.random().toString(36).slice(2, 8),
    category: 'bridal',
    question: '',
    answerHtml: '',
    order,
    enabled: true,
  };
}

/** Reassign `order` to match current display index (1-based). */
function renumber(items: CmsFaqEntry[]): CmsFaqEntry[] {
  return items.map((it, idx) => ({ ...it, order: idx + 1 }));
}

export default function FaqEditor({ initial }: { initial: CmsFaqEntry[] }) {
  // Sort incoming by `order` so initial display matches saved order.
  const sorted = [...initial].sort((a, b) => a.order - b.order);
  const [items, setItems] = useState<CmsFaqEntry[]>(sorted);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const update = (i: number, patch: Partial<CmsFaqEntry>) =>
    setItems((p) => p.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  const remove = (i: number) =>
    setItems((p) => p.filter((_, idx) => idx !== i));
  const add = () =>
    setItems((p) => [...p, blankEntry(p.length + 1)]);

  const moveUp = (i: number) =>
    setItems((p) => {
      if (i <= 0 || i >= p.length) return p;
      const next = p.slice();
      [next[i - 1], next[i]] = [next[i], next[i - 1]];
      return next;
    });
  const moveDown = (i: number) =>
    setItems((p) => {
      if (i < 0 || i >= p.length - 1) return p;
      const next = p.slice();
      [next[i + 1], next[i]] = [next[i], next[i + 1]];
      return next;
    });

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      // Renumber so order matches current display before persisting.
      const renumbered = renumber(items);
      setItems(renumbered);
      await saveFaqAction(renumbered);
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
        <h1>FAQ</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn-ghost" onClick={add} type="button">
            + Add question
          </button>
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        Help-centre entries. Group by category — display order on the storefront
        is set by the arrows below. Order is renumbered on save.
      </p>

      {items.length === 0 && (
        <div className="adm-empty">
          <p>No questions yet.</p>
          <button className="adm-btn" onClick={add} type="button">
            + Add your first question
          </button>
        </div>
      )}

      <div className="adm-grid">
        {items.map((q, i) => (
          <article key={q.id} className="adm-card">
            <header className="adm-card-head">
              <strong>
                #{i + 1} — {q.question || 'New question'}
              </strong>
              <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="adm-btn-ghost adm-btn-tiny"
                  onClick={() => moveUp(i)}
                  disabled={i === 0}
                  aria-label="Move up"
                  title="Move up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="adm-btn-ghost adm-btn-tiny"
                  onClick={() => moveDown(i)}
                  disabled={i === items.length - 1}
                  aria-label="Move down"
                  title="Move down"
                >
                  ↓
                </button>
                <label
                  style={{
                    display: 'inline-flex',
                    gap: 8,
                    alignItems: 'center',
                    marginLeft: 8,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={q.enabled}
                    onChange={(ev) => update(i, { enabled: ev.target.checked })}
                  />
                  Enabled
                </label>
              </div>
            </header>

            <div className="adm-row">
              <label>
                Category
                <select
                  value={q.category}
                  onChange={(ev) =>
                    update(i, { category: ev.target.value as CmsFaqCategory })
                  }
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Question
              <input
                type="text"
                maxLength={280}
                value={q.question}
                onChange={(ev) => update(i, { question: ev.target.value })}
                placeholder="Do you ship internationally?"
              />
            </label>

            <label>
              Answer (HTML)
              <textarea
                rows={4}
                value={q.answerHtml}
                onChange={(ev) => update(i, { answerHtml: ev.target.value })}
                placeholder="<p>Yes — fully insured shipping to most countries.</p>"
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
    </div>
  );
}
