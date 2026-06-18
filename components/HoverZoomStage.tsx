'use client';

import Image from 'next/image';
import { useState } from 'react';

/**
 * PDP main-image stage with hover-zoom + click-to-lightbox.
 *
 *   - Desktop hover → image scales 2× from cursor position
 *     (transform-origin tracks mouse, CSS does the rest — no JS animation loop)
 *   - Click anywhere → fires `onClick` (caller opens lightbox)
 *   - Touch devices: no hover effect (pointer:fine media query). Tap opens
 *     lightbox via the same onClick handler.
 *   - Mouse leave → instantly snaps back to centered scale(1)
 *
 * Accessibility: rendered as a <button> so it's keyboard-reachable and
 * announces as a button to screen readers. Enter / Space activate
 * (opens lightbox).
 */

export interface HoverZoomStageProps {
  src: string;
  alt: string;
  priority?: boolean;
  /** unique key for image animation between slides */
  imgKey?: string | number;
  onClick: () => void;
}

const ZOOM_LEVEL = 2;

export default function HoverZoomStage({
  src,
  alt,
  priority,
  imgKey,
  onClick,
}: HoverZoomStageProps) {
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const [zoomed, setZoomed] = useState(false);

  function handleMove(e: React.MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setOrigin({
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    });
  }

  return (
    <button
      type="button"
      className="hover-zoom-stage"
      aria-label={`${alt} — click to open full-size gallery`}
      onClick={onClick}
      onMouseEnter={() => setZoomed(true)}
      onMouseLeave={() => setZoomed(false)}
      onMouseMove={handleMove}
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
  );
}
