'use client';

import { useEffect } from 'react';
import { hasAnalyticsConsent } from '@/lib/analytics/consent';

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST;

/**
 * PostHog mount point. The `posthog-js` library (~50 KB gzipped) is
 * dynamically imported inside the effect, AFTER the consent + env
 * checks pass. Eager `import posthog from 'posthog-js'` at module
 * scope pulled the entire library into the shared chunk on every
 * route, even for visitors who declined analytics — accounting for
 * roughly 30 % of the 87.5 KB First Load JS budget. Audit S3.
 *
 * Init runs once (guarded via `__posthog_init`) so hot-reload + the
 * subsequent re-mount after the cookie banner closes don't reinit.
 */
export default function PostHogProvider() {
  useEffect(() => {
    if (!KEY || !HOST) return;
    if (!hasAnalyticsConsent()) return;
    if (typeof window === 'undefined') return;
    if ((window as { __posthog_init?: boolean }).__posthog_init) return;

    let cancelled = false;
    (async () => {
      const { default: posthog } = await import('posthog-js');
      if (cancelled) return;
      posthog.init(KEY, {
        api_host: HOST,
        capture_pageview: true,
        capture_pageleave: true,
        autocapture: false, // explicit tracking only — better signal quality
        person_profiles: 'identified_only',
        // GDPR / IT-Act friendly defaults
        disable_session_recording: true,
        opt_out_capturing_by_default: false,
      });
      // Publish the live instance so `lib/analytics/track.ts` can fire
      // events without statically importing posthog-js (which would
      // pull the SDK into every consumer's bundle).
      (window as { __posthog?: typeof posthog }).__posthog = posthog;
      (window as { __posthog_init?: boolean }).__posthog_init = true;
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
