'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * PDP main-image stage.
 *
 *   - Desktop (fine pointer): hover → image scales 2× from cursor position.
 *   - Any device: click / tap → opens a fullscreen zoom overlay with a Back
 *     button. This is the mobile zoom (the inline gallery image is small on a
 *     phone; the overlay shows it full-screen, and native pinch zooms further).
 *   - Esc closes the overlay; body scroll is locked while open.
 */

export interface HoverZoomStageProps {
  src: string;
  alt: string;
  priority?: boolean;
  /** unique key for image animation between slides */
  imgKey?: string | number;
}

const ZOOM_LEVEL = 2;

export default function HoverZoomStage({
  src,
  alt,
  priority,
  imgKey,
}: HoverZoomStageProps) {
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const [zoomed, setZoomed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  function handleMove(e: React.MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setOrigin({
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    });
  }

  // Esc to close + lock body scroll while the overlay is open.
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
    };
  }, [lightboxOpen]);

  return (
    <>
      <button
        type="button"
        className="hover-zoom-stage"
        aria-label="Zoom image"
        onMouseEnter={() => setZoomed(true)}
        onMouseLeave={() => setZoomed(false)}
        onMouseMove={handleMove}
        onClick={() => setLightboxOpen(true)}
      >
        <div
          className="hover-zoom-inner"
          style={{
            transformOrigin: `${origin.x}% ${origin.y}%`,
            transform: zoomed ? `scale(${ZOOM_LEVEL})` : 'scale(1)',
          }}
        >
          <Image
            key={imgKey}
            src={src}
            alt={alt}
            fill
            sizes="(max-width: 768px) 100vw, 50vw"
            priority={priority}
            className="hover-zoom-img"
          />
        </div>
      </button>

      {/* Portal to <body> so the overlay escapes the PDP page-animation
          stacking context and reliably covers the nav. */}
      {lightboxOpen &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="zoom-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={alt}
        >
          <button
            type="button"
            className="zoom-lightbox-back"
            onClick={() => setLightboxOpen(false)}
            aria-label="Back"
            autoFocus
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M10 3 5 8l5 5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Back</span>
          </button>
          {/* Tapping the backdrop also closes; the image stops propagation. */}
          <div
            className="zoom-lightbox-backdrop"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="zoom-lightbox-stage"
              onClick={(e) => e.stopPropagation()}
            >
              <Image
                src={src}
                alt={alt}
                fill
                sizes="100vw"
                className="zoom-lightbox-img"
                priority
              />
            </div>
          </div>
        </div>,
          document.body
        )}
    </>
  );
}
