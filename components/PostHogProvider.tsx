'use client';

import { useEffect } from 'react';
import posthog from 'posthog-js';
import { hasAnalyticsConsent } from '@/lib/analytics/consent';

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST;

export default function PostHogProvider() {
  useEffect(() => {
    if (!KEY || !HOST) return;
    if (!hasAnalyticsConsent()) return;

    if (typeof window !== 'undefined' && !(window as any).__posthog_init) {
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
      (window as any).__posthog_init = true;
    }
  }, []);

  return null;
}
