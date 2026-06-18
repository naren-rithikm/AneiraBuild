'use client';

import Image from 'next/image';
import { useState } from 'react';

/**
 * PDP main-image stage with hover-zoom only.
 *
 *   - Desktop hover → image scales 2× from cursor position
 *     (transform-origin tracks mouse; CSS does the easing)
 *   - Mouse leave → snaps back to centered scale(1)
 *   - Touch / coarse-pointer devices: no hover effect via CSS media
 *     query. The image is static — users still get the browser's
 *     native pinch-to-zoom on the underlying image.
 *
 * No click interaction. Earlier iterations opened a fullscreen
 * lightbox on click; operator feedback was "remove click, keep hover
 * only". The wrapper is rendered as a plain <div> (not a <button>)
 * because there is no activatable action — a button with no handler
 * is misleading to screen readers.
 *
 * Accessibility: the image carries its alt text; sighted keyboard
 * users tab past the gallery without a stuck focus stop. Reduced
 * motion respected via CSS.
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

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setOrigin({
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    });
  }

  return (
    <div
      className="hover-zoom-stage"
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
    </div>
  );
}
