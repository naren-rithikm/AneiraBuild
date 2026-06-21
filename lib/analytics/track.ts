'use client';
import { hasAnalyticsConsent } from './consent';

/**
 * Fire a PostHog event from a client component without statically
 * importing `posthog-js`. Audit S3 — the static import here pulled the
 * library into the bundle of every consumer (PDPView, etc.), which
 * meant ~50 KB of analytics SDK in the page-specific First Load JS
 * regardless of whether the visitor had granted consent.
 *
 * Now `track()` reads the live instance from `window.__posthog`,
 * populated by `components/PostHogProvider` after a dynamic
 * `import('posthog-js')` runs ONLY when consent is granted. Without
 * consent — or before PostHogProvider has loaded the SDK — the call
 * is a silent no-op.
 *
 * The call site contract is unchanged: still synchronous, still
 * void. No await needed; no consumer has to know analytics is
 * lazy-loaded.
 */

type CapturingPostHog = {
  capture: (event: string, properties?: Record<string, unknown>) => void;
  identify: (
    distinctId: string,
    properties?: Record<string, unknown>
  ) => void;
};

function instance(): CapturingPostHog | null {
  if (typeof window === 'undefined') return null;
  const ph = (window as { __posthog?: CapturingPostHog }).__posthog;
  return ph ?? null;
}

export function track(event: string, properties?: Record<string, unknown>): void {
  if (!hasAnalyticsConsent()) return;
  const ph = instance();
  if (!ph) return;
  try {
    ph.capture(event, properties);
  } catch {
    /* swallow — analytics never throws */
  }
}

export function identify(
  distinctId: string,
  properties?: Record<string, unknown>
): void {
  if (!hasAnalyticsConsent()) return;
  const ph = instance();
  if (!ph) return;
  try {
    ph.identify(distinctId, properties);
  } catch {
    /* swallow */
  }
}
