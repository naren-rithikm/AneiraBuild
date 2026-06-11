'use client';

import { useState } from 'react';
import { saveBannersAction } from '@/actions/admin';
import ImageUploader from './ImageUploader';
import MediaPicker from './MediaPicker';
import BannerPreview from './BannerPreview';
import type {
  BannerSlot,
  BannerSurface,
  BannerTextColor,
  BannerVariant,
  CmsBanner,
  CollectionKey
} from '@/lib/cms/types';

const SLOTS: { value: BannerSlot; label: string; hint: string }[] = [
  { value: 'announce', label: 'Announcement bar', hint: 'Sticky strip above the nav, site-wide.' },
  { value: 'home-pre-hero', label: 'Home (above hero)', hint: 'Campaign card on the homepage, above the hero.' },
  { value: 'plp-top', label: 'Shop (top of grid)', hint: 'Above the product grid. Can target one collection.' },
  { value: 'pdp-mid', label: 'Product (mid)', hint: 'Between product details and related items.' },
  { value: 'cart-upsell', label: 'Cart drawer (upsell)', hint: 'Below the cart lines.' },
  { value: 'footer-pre', label: 'Pre-footer', hint: 'Wide campaign band above the footer.' }
];

const VARIANTS: { value: BannerVariant; label: string }[] = [
  { value: 'minimal', label: 'Minimal (single-line strip)' },
  { value: 'rich', label: 'Rich (eyebrow + title + body)' },
  { value: 'image', label: 'Image (full background)' }
];

const SURFACES: { value: BannerSurface; label: string }[] = [
  { value: 'cream', label: 'Cream' },
  { value: 'ivory', label: 'Ivory' },
  { value: 'navy', label: 'Navy' },
  { value: 'navy-deep', label: 'Navy deep' },
  { value: 'gold', label: 'Gold' }
];

const TEXT_COLORS: { value: BannerTextColor; label: string }[] = [
  { value: 'navy', label: 'Navy' },
  { value: 'ink', label: 'Ink' },
  { value: 'cream', label: 'Cream' },
  { value: 'gold-soft', label: 'Gold (soft)' }
];

const COLLECTIONS: { value: CollectionKey | ''; label: string }[] = [
  { value: '', label: 'All collections' },
  { value: 'everyday-gold', label: 'Everyday Gold' },
  { value: 'bridal-gold', label: 'Bridal Gold' },
  { value: 'lab-diamond', label: 'Lab-grown Diamonds' },
  { value: 'silver', label: 'Silver' }
];

function newBanner(slot: BannerSlot = 'home-pre-hero'): CmsBanner {
  const id = 'b' + Math.random().toString(36).slice(2, 8);
  return {
    id,
    slot,
    enabled: true,
    validFrom: null,
    validUntil: null,
    variant: slot === 'announce' ? 'minimal' : 'rich',
    eyebrow: '',
    titleHtml: '',
    body: '',
    ctaText: '',
    ctaHref: '/',
    image: '',
    textColor: 'cream',
    surface: 'navy',
    collectionKey: null
  };
}

export default function BannersEditor({ initial }: { initial: CmsBanner[] }) {
  const [banners, setBanners] = useState<CmsBanner[]>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);

  const update = (i: number, patch: Partial<CmsBanner>) => {
    setBanners((prev) => prev.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  };
  const remove = (i: number) => {
    setPickerIndex(null);
    setBanners((prev) => prev.filter((_, idx) => idx !== i));
  };
  const add = () => setBanners((prev) => [...prev, newBanner()]);
  const duplicate = (i: number) => {
    setPickerIndex(null);
    setBanners((prev) => {
      const src = prev[i];
      if (!src) return prev;
      const copy: CmsBanner = {
        ...src,
        id: 'b' + Math.random().toString(36).slice(2, 8)
      };
      const next = prev.slice();
      next.splice(i + 1, 0, copy);
      return next;
    });
  };
  const moveUp = (i: number) => {
    setPickerIndex(null);
    setBanners((prev) => {
      if (i <= 0 || i >= prev.length) return prev;
      const next = prev.slice();
      [next[i - 1], next[i]] = [next[i], next[i - 1]];
      return next;
    });
  };
  const moveDown = (i: number) => {
    setPickerIndex(null);
    setBanners((prev) => {
      if (i < 0 || i >= prev.length - 1) return prev;
      const next = prev.slice();
      [next[i + 1], next[i]] = [next[i], next[i + 1]];
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveBannersAction(banners);
      setMsg('Saved.');
    } catch (err) {
      setMsg(
        'Save failed: ' +
          (err instanceof Error ? err.message : 'unknown error')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>Campaign Banners</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn-ghost" onClick={add} type="button">
            + Add banner
          </button>
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        Slot determines where the banner appears. Only the first enabled banner
        whose date window covers <em>now</em> renders per slot. Image uploads
        are stored in your CMS image bucket.
      </p>

      {banners.length === 0 && (
        <div className="adm-empty">
          <p>No banners yet.</p>
          <button className="adm-btn" onClick={add} type="button">
            + Add your first banner
          </button>
        </div>
      )}

      <div className="adm-grid">
        {banners.map((b, i) => (
          <article key={b.id + ':' + i} className="adm-card">
            <header className="adm-card-head">
              <strong>{b.eyebrow || b.body || b.titleHtml || 'New banner'}</strong>
              <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="adm-btn-ghost adm-btn-tiny"
                  onClick={() => moveUp(i)}
                  disabled={i === 0}
                  aria-label="Move banner up"
                  title="Move up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="adm-btn-ghost adm-btn-tiny"
                  onClick={() => moveDown(i)}
                  disabled={i === banners.length - 1}
                  aria-label="Move banner down"
                  title="Move down"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="adm-btn-ghost adm-btn-tiny"
                  onClick={() => duplicate(i)}
                  aria-label="Duplicate banner"
                  title="Duplicate"
                >
                  ⎘
                </button>
                <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginLeft: 8 }}>
                  <input
                    type="checkbox"
                    checked={b.enabled}
                    onChange={(e) => update(i, { enabled: e.target.checked })}
                  />
                  Enabled
                </label>
              </div>
            </header>

            <div className="adm-card-grid">
              <div className="adm-card-body">

            <div className="adm-row">
              <label>
                Slot
                <select
                  value={b.slot}
                  onChange={(e) => update(i, { slot: e.target.value as BannerSlot })}
                >
                  {SLOTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Variant
                <select
                  value={b.variant}
                  onChange={(e) =>
                    update(i, { variant: e.target.value as BannerVariant })
                  }
                >
                  {VARIANTS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Eyebrow
              <input
                type="text"
                value={b.eyebrow}
                onChange={(e) => update(i, { eyebrow: e.target.value })}
                placeholder="NEW · Bridal Lightweight 2026"
              />
            </label>

            <label>
              Title (HTML — &lt;em&gt; for italics)
              <input
                type="text"
                value={b.titleHtml}
                onChange={(e) => update(i, { titleHtml: e.target.value })}
                placeholder="Hand-finished, <em>ready Diwali</em>"
              />
            </label>

            <label>
              Body
              <textarea
                value={b.body}
                rows={3}
                onChange={(e) => update(i, { body: e.target.value })}
                placeholder="Free insured shipping on orders over ₹50,000."
              />
            </label>

            <div className="adm-row">
              <label>
                CTA text
                <input
                  type="text"
                  value={b.ctaText}
                  onChange={(e) => update(i, { ctaText: e.target.value })}
                  placeholder="Discover"
                />
              </label>
              <label>
                CTA href
                <input
                  type="text"
                  value={b.ctaHref}
                  onChange={(e) => update(i, { ctaHref: e.target.value })}
                  placeholder="/shop/bridal-gold"
                />
              </label>
            </div>

            <div className="adm-row">
              <label>
                Surface
                <select
                  value={b.surface}
                  onChange={(e) =>
                    update(i, { surface: e.target.value as BannerSurface })
                  }
                >
                  {SURFACES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Text color
                <select
                  value={b.textColor}
                  onChange={(e) =>
                    update(i, { textColor: e.target.value as BannerTextColor })
                  }
                >
                  {TEXT_COLORS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {b.slot === 'plp-top' && (
              <label>
                Collection (only show on)
                <select
                  value={b.collectionKey ?? ''}
                  onChange={(e) =>
                    update(i, {
                      collectionKey:
                        e.target.value === ''
                          ? null
                          : (e.target.value as CollectionKey)
                    })
                  }
                >
                  {COLLECTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {b.variant === 'image' && (
              <div>
                <span className="adm-field-label">Image</span>
                <div className="adm-image-row">
                  {b.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      className="adm-image-thumb"
                      src={b.image}
                      alt="Selected banner background"
                    />
                  ) : (
                    <div
                      className="adm-image-thumb"
                      aria-hidden="true"
                      style={{ background: 'var(--ivory)' }}
                    />
                  )}
                  <button
                    type="button"
                    className="adm-btn-ghost adm-btn-tiny"
                    onClick={() => setPickerIndex(i)}
                  >
                    Choose from library
                  </button>
                </div>
                <ImageUploader
                  value={b.image ? [b.image] : []}
                  onChange={(next) => update(i, { image: next[0] ?? '' })}
                  prefix={'banner-' + b.slot}
                  single
                />
              </div>
            )}

            <div className="adm-row">
              <label>
                Valid from (ISO, optional)
                <input
                  type="datetime-local"
                  value={
                    b.validFrom
                      ? new Date(b.validFrom).toISOString().slice(0, 16)
                      : ''
                  }
                  onChange={(e) =>
                    update(i, {
                      validFrom: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null
                    })
                  }
                />
              </label>
              <label>
                Valid until (ISO, optional)
                <input
                  type="datetime-local"
                  value={
                    b.validUntil
                      ? new Date(b.validUntil).toISOString().slice(0, 16)
                      : ''
                  }
                  onChange={(e) =>
                    update(i, {
                      validUntil: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null
                    })
                  }
                />
              </label>
            </div>

              </div>
              <div className="adm-card-preview">
                <BannerPreview banner={b} />
              </div>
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
            update(pickerIndex, { image: url });
            setPickerIndex(null);
          }}
          onClose={() => setPickerIndex(null)}
          prefix={'banner-' + (banners[pickerIndex]?.slot ?? 'home-pre-hero')}
        />
      )}
    </div>
  );
}
