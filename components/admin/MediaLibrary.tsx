'use client';

import { useEffect, useState } from 'react';
import { deleteMediaAction } from '@/actions/admin';

type Item = { path: string; publicUrl: string; bytes: number; createdAt: string };
type Status = 'loading' | 'ready' | 'error';

export default function MediaLibrary() {
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [q, setQ] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    fetch('/api/admin/media')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => {
        if (cancelled) return;
        setItems(d.items ?? []);
        setStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = items.filter((i) => i.path.toLowerCase().includes(q.toLowerCase()));

  const handleDelete = async (path: string) => {
    if (!window.confirm(`Delete "${path}"? This cannot be undone.`)) return;
    setDeleting(path);
    setErr(null);
    try {
      await deleteMediaAction(path);
      setItems((p) => p.filter((i) => i.path !== path));
    } catch (e) {
      setErr('Delete failed: ' + (e instanceof Error ? e.message : 'unknown'));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>Media Library</h1>
        <input
          className="adm-modal-search"
          style={{ maxWidth: 260 }}
          placeholder="Search media…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <p className="adm-hint">
        Every image uploaded across the admin. Deleting an image here removes it
        from Supabase Storage immediately. Files referenced by banners / edits /
        articles will become broken — check before deleting.
      </p>

      {err && <div className="adm-msg">{err}</div>}

      {status === 'loading' && <p className="adm-modal-msg">Loading…</p>}
      {status === 'error' && (
        <p className="adm-modal-msg adm-modal-msg--error">Failed to load media.</p>
      )}

      {status === 'ready' && (
        <div className="adm-media-grid">
          {filtered.map((m) => (
            <div key={m.path} className="adm-media-cell adm-media-cell--listing">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={m.publicUrl}
                alt={`Media file ${m.path}`}
                width={120}
                height={120}
                loading="lazy"
              />
              <div className="adm-media-cell-meta">
                <span className="adm-media-cell-name" title={m.path}>{m.path}</span>
                <button
                  type="button"
                  className="adm-media-delete"
                  onClick={() => handleDelete(m.path)}
                  disabled={deleting === m.path}
                  aria-label={`Delete ${m.path}`}
                >
                  {deleting === m.path ? '…' : '×'}
                </button>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="adm-modal-msg" role="status" aria-live="polite">
              No media found.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
