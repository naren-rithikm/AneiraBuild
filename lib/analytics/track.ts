'use client';
import posthog from 'posthog-js';
import { hasAnalyticsConsent } from './consent';

export function track(event: string, properties?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  if (!hasAnalyticsConsent()) return;
  try {
    posthog.capture(event, properties);
  } catch {}
}

export function identify(distinctId: string, properties?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  if (!hasAnalyticsConsent()) return;
  try {
    posthog.identify(distinctId, properties);
  } catch {}
}
