'use client';

import { useEffect, useRef, useState } from 'react';
import ImageUploader from './ImageUploader';

type Item = { path: string; publicUrl: string };
type Status = 'loading' | 'ready' | 'error';

export default function MediaPicker({
  onPick,
  onClose,
  prefix,
}: {
  onPick: (url: string) => void;
  onClose: () => void;
  prefix: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [q, setQ] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    searchRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const filtered = items.filter((i) => i.path.toLowerCase().includes(q.toLowerCase()));

  return (
    <div
      className="adm-modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Media library"
    >
      <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
        <header className="adm-modal-head">
          <input
            ref={searchRef}
            className="adm-modal-search"
            placeholder="Search media…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button
            type="button"
            className="adm-modal-close"
            aria-label="Close media library"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className="adm-modal-upload">
          <ImageUploader
            value={[]}
            onChange={(urls) => {
              if (urls[0]) onPick(urls[0]);
            }}
            prefix={prefix}
            single
          />
        </div>

        {status === 'loading' && <p className="adm-modal-msg">Loading…</p>}
        {status === 'error' && (
          <p className="adm-modal-msg adm-modal-msg--error">Failed to load media library.</p>
        )}

        {status === 'ready' && (
          <div className="adm-media-grid">
            {filtered.map((m) => (
              <button
                key={m.path}
                type="button"
                className="adm-media-cell"
                onClick={() => onPick(m.publicUrl)}
                title={m.path}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={m.publicUrl}
                  alt={`Media file ${m.path}`}
                  width={120}
                  height={120}
                  loading="lazy"
                />
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="adm-modal-msg" role="status" aria-live="polite">
                No media matches your search.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
