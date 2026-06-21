'use client';

import { useEffect } from 'react';

/**
 * Site-wide `.reveal` observer. SSR markup ships nodes with a `reveal`
 * class; this client component upgrades them to use IntersectionObserver
 * so they fade in on scroll.
 *
 * Audit S4: the previous implementation watched the entire DOM for
 * mutations and re-ran `querySelectorAll('.reveal:not(.in)')` on EVERY
 * mutation. During hydration React fires hundreds of mutations site-
 * wide; the observer's callback executed for each, hammering the main
 * thread and adding 150-300 ms to time-to-interactive on mobile.
 *
 * The new shape:
 *   1. Initial attach picks up all SSR'd reveals.
 *   2. MutationObserver still watches `document.body` (because reveals
 *      can be added by client components like Drawers), but the
 *      callback FIRST scans the mutation list and only schedules an
 *      attach if a `.reveal` node was actually added. Hydration mutations
 *      that add nothing reveal-related cost zero work.
 *   3. The schedule is rAF-debounced so a burst of additions during the
 *      same frame coalesces into one attach pass.
 */
export default function RevealObserver() {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -60px 0px' }
    );

    const attach = () => {
      document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
    };
    attach();

    let pending = false;
    let rafId: number | null = null;
    const scheduleAttach = () => {
      if (pending) return;
      pending = true;
      rafId = requestAnimationFrame(() => {
        pending = false;
        rafId = null;
        attach();
      });
    };

    function mutationIntroducesReveal(mutations: MutationRecord[]): boolean {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (
            node.classList.contains('reveal') ||
            node.querySelector?.('.reveal')
          ) {
            return true;
          }
        }
      }
      return false;
    }

    const mo = new MutationObserver((mutations) => {
      if (mutationIntroducesReveal(mutations)) scheduleAttach();
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return null;
}
