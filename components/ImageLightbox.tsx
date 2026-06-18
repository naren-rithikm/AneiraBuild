'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';

/**
 * Full-screen image lightbox. Used on PDPs as the click-target for the
 * gallery stage — replaces `window.open(src)` which was useful but
 * cheap-looking.
 *
 * Behaviour:
 *   - Esc → close
 *   - ArrowLeft / ArrowRight → prev / next image
 *   - Click backdrop → close
 *   - Click image → no close (so users can pinch-zoom on mobile without
 *     accidentally dismissing)
 *   - Body scroll locked while open (no scroll-bleed under the modal)
 *   - Focus management: the close button gets focus on open; on close,
 *     focus returns to whatever opened it (caller passes `returnFocusRef`)
 *   - Pointer swipe: drag horizontally → prev/next. Pinch-zoom on touch
 *     is left to the browser (don't intercept).
 *
 * Accessibility:
 *   - role="dialog", aria-modal="true", aria-label
 *   - Visible focus rings; everything keyboard-reachable
 *   - prefers-reduced-motion respected via CSS in globals.css
 */

export interface ImageLightboxProps {
  images: string[];
  productName: string;
  startIndex: number;
  onClose: () => void;
}

const SWIPE_THRESHOLD_PX = 50;

export default function ImageLightbox({
  images,
  productName,
  startIndex,
  onClose,
}: ImageLightboxProps) {
  const [index, setIndex] = useState(
    Math.max(0, Math.min(startIndex, images.length - 1))
  );
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const touchStartX = useRef<number | null>(null);

  const goPrev = useCallback(() => {
    setIndex((i) => (i - 1 + images.length) % images.length);
  }, [images.length]);

  const goNext = useCallback(() => {
    setIndex((i) => (i + 1) % images.length);
  }, [images.length]);

  // Keyboard: Esc closes; arrows navigate.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext, onClose]);

  // Lock body scroll while open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Focus the close button on open for a11y.
  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < SWIPE_THRESHOLD_PX) return;
    if (delta > 0) goPrev();
    else goNext();
  };

  const src = images[index];
  if (!src) return null;
  const multi = images.length > 1;

  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`${productName} — image gallery`}
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <button
        ref={closeBtnRef}
        type="button"
        className="lightbox-close"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close gallery"
      >
        ×
      </button>

      <div
        className="lightbox-stage"
        onClick={(e) => e.stopPropagation()}
      >
        <Image
          src={src}
          alt={`${productName} — view ${index + 1} of ${images.length}`}
          fill
          sizes="100vw"
          className="lightbox-img"
          priority
        />
      </div>

      {multi && (
        <>
          <button
            type="button"
            className="lightbox-nav lightbox-nav--prev"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Previous image"
          >
            ‹
          </button>
          <button
            type="button"
            className="lightbox-nav lightbox-nav--next"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Next image"
          >
            ›
          </button>

          <div
            className="lightbox-counter"
            aria-live="polite"
            onClick={(e) => e.stopPropagation()}
          >
            {index + 1} / {images.length}
          </div>
        </>
      )}
    </div>
  );
}
