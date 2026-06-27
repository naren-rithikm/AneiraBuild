'use client';

import { useEffect } from 'react';

/**
 * Subtle parallax shift on the homepage hero background. Effect is
 * intentionally small (0.25× scroll Y, capped at viewport height) —
 * enough to add depth, not so much that the image runs off-screen.
 *
 * Audit fix — skip the effect entirely when the visitor has set
 * `prefers-reduced-motion: reduce`. Parallax is a classic vestibular
 * trigger; honour the OS-level preference. Also skip on coarse
 * pointers (touch devices) — the scroll-driven movement is mostly
 * invisible at touch scroll velocities and adds main-thread cost.
 */
export default function HeroParallax() {
  useEffect(() => {
    // Bail out under reduced-motion or on touch-only devices. The
    // CSS `.hero-bg { transform: ... var(--parallax, 0px) }`
    // declaration falls back to 0px when we never set the variable.
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const coarsePointer =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
    if (reduceMotion || coarsePointer) return;

    let raf = 0;
    const el = document.querySelector<HTMLElement>('.hero-bg');
    if (!el) return;

    const update = () => {
      const y = Math.min(window.scrollY, window.innerHeight);
      el.style.setProperty('--parallax', (y * 0.25).toFixed(1) + 'px');
      raf = 0;
    };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return null;
}
