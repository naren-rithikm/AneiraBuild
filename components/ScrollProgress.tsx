'use client';

import { useEffect, useState } from 'react';

/**
 * Gold scroll-progress bar pinned to the top of the viewport.
 *
 * Audit S7 — was setState on every scroll event (synchronous,
 * un-throttled). During hydration + first scroll React fired multiple
 * state updates per frame, blocking paint. Now rAF-throttled: the
 * scroll listener flags a pending update and schedules at most one
 * setState per animation frame.
 */
export default function ScrollProgress() {
  const [pct, setPct] = useState(0);

  useEffect(() => {
    let raf = 0;
    let pending = false;

    const measure = () => {
      pending = false;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const next = max <= 0 ? 0 : (window.scrollY / max) * 100;
      setPct(next);
    };

    const onScroll = () => {
      if (pending) return;
      pending = true;
      raf = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Audit fix — was animating `width` which forces a layout +
  // paint per frame. transform: scaleX() runs purely on the
  // compositor → 60 fps on every device. The CSS sets
  // `transform-origin: left` so the bar grows from the
  // left edge identically to the old behaviour.
  return (
    <div
      className="scroll-progress"
      style={{ transform: `scaleX(${pct / 100})` }}
    />
  );
}
