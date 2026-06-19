'use client';

import { useEffect, useRef } from 'react';

/**
 * Ring + chain size guide. Opens from the PDP "Size guide" link instead
 * of forcing the customer into a mailto. Indian ring size convention
 * (BIS IS 5400 numeric scale + circumference / diameter columns).
 *
 * Accessibility:
 *   - role="dialog" + aria-modal="true" + aria-labelledby
 *   - Esc closes
 *   - Click backdrop closes
 *   - Body scroll locked while open
 *   - Focus moves to the close button on open
 *   - prefers-reduced-motion respected via CSS in enhancements.css
 */

export interface SizeGuideModalProps {
  open: boolean;
  onClose: () => void;
}

// Source: BIS IS 5400. Same numbering used by every Indian retail
// jeweller; matches Tanishq + CaratLane + Bhima reference charts.
const RING_SIZES: ReadonlyArray<{ size: string; diameterMm: number; circumferenceMm: number }> = [
  { size: '6', diameterMm: 14.0, circumferenceMm: 44.0 },
  { size: '8', diameterMm: 14.7, circumferenceMm: 46.2 },
  { size: '10', diameterMm: 15.3, circumferenceMm: 48.0 },
  { size: '12', diameterMm: 16.0, circumferenceMm: 50.3 },
  { size: '14', diameterMm: 16.6, circumferenceMm: 52.2 },
  { size: '16', diameterMm: 17.3, circumferenceMm: 54.4 },
  { size: '18', diameterMm: 17.9, circumferenceMm: 56.3 },
  { size: '20', diameterMm: 18.6, circumferenceMm: 58.5 },
  { size: '22', diameterMm: 19.4, circumferenceMm: 60.9 },
  { size: '24', diameterMm: 20.0, circumferenceMm: 63.0 },
];

const CHAIN_LENGTHS: ReadonlyArray<{ name: string; lengthInches: string; sits: string }> = [
  { name: 'Choker', lengthInches: '14"', sits: 'High on the neck' },
  { name: 'Princess', lengthInches: '16-18"', sits: 'Just below the collarbone' },
  { name: 'Matinee', lengthInches: '20-24"', sits: 'On the bust line' },
  { name: 'Opera', lengthInches: '28-36"', sits: 'Below the bust' },
];

export default function SizeGuideModal({ open, onClose }: SizeGuideModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      lastFocusedRef.current = document.activeElement;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => closeBtnRef.current?.focus());

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      lastFocusedRef.current?.focus?.();
      lastFocusedRef.current = null;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div className="overlay show" onClick={onClose} />
      <div
        className="size-guide-modal show"
        role="dialog"
        aria-modal="true"
        aria-labelledby="size-guide-title"
      >
        <div className="size-guide-modal-inner">
          <button
            ref={closeBtnRef}
            className="size-guide-modal-close"
            onClick={onClose}
            aria-label="Close size guide"
            type="button"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 2l12 12M2 14 14 2" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>

          <span className="label">Find your size</span>
          <h3 id="size-guide-title">Size guide</h3>
          <p className="size-guide-lede">
            Indian ring size standard (BIS IS 5400). When in doubt, size up — your
            piece can be adjusted in the atelier within 30 days.
          </p>

          <section className="size-guide-section">
            <h4>Ring sizes</h4>
            <div className="size-guide-table-wrap">
              <table className="size-guide-table">
                <thead>
                  <tr>
                    <th scope="col">Size</th>
                    <th scope="col">Diameter</th>
                    <th scope="col">Circumference</th>
                  </tr>
                </thead>
                <tbody>
                  {RING_SIZES.map((r) => (
                    <tr key={r.size}>
                      <td>{r.size}</td>
                      <td>{r.diameterMm.toFixed(1)} mm</td>
                      <td>{r.circumferenceMm.toFixed(1)} mm</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="size-guide-section">
            <h4>How to measure</h4>
            <ol className="size-guide-howto">
              <li>
                Wrap a strip of paper around the base of the finger you want to
                size.
              </li>
              <li>
                Mark where the paper overlaps, then measure the length in mm —
                that's your circumference.
              </li>
              <li>Match it to the closest size in the table above.</li>
              <li>
                Measure at the end of the day; fingers are smallest in the
                morning and swell with warmth.
              </li>
            </ol>
          </section>

          <section className="size-guide-section">
            <h4>Chain lengths</h4>
            <div className="size-guide-table-wrap">
              <table className="size-guide-table">
                <thead>
                  <tr>
                    <th scope="col">Style</th>
                    <th scope="col">Length</th>
                    <th scope="col">Where it sits</th>
                  </tr>
                </thead>
                <tbody>
                  {CHAIN_LENGTHS.map((c) => (
                    <tr key={c.name}>
                      <td>{c.name}</td>
                      <td>{c.lengthInches}</td>
                      <td>{c.sits}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="size-guide-foot">
            Need help? Book an{' '}
            <a href="/atelier/book" className="link" onClick={onClose}>
              atelier visit
            </a>{' '}
            for an in-person fitting, or message us on WhatsApp.
          </p>
        </div>
      </div>
    </>
  );
}
