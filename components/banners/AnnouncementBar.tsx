'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CmsBanner } from '@/lib/cms/types';

const DISMISS_KEY_PREFIX = 'aneira.announceDismissed.';

/**
 * Sticky top-of-page announcement strip. Lives ABOVE the nav so it's the
 * first thing every visitor sees. Dismissible per-banner-id via
 * localStorage so the same campaign doesn't pester repeat visitors.
 *
 * Rendered as a client component because the dismissal state is local.
 * Reads the CmsBanner from a server-component parent.
 */
export default function AnnouncementBar({ banner }: { banner: CmsBanner | null }) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!banner) return;
    try {
      const flag = window.localStorage.getItem(DISMISS_KEY_PREFIX + banner.id);
      if (flag === '1') setDismissed(true);
    } catch {
      /* ignore */
    }
  }, [banner]);

  if (!banner || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY_PREFIX + banner.id, '1');
    } catch {
      /* ignore */
    }
  };

  const className = `announce announce--${banner.surface} announce-text--${banner.textColor}`;

  return (
    <div className={className} role="region" aria-label="Site announcement">
      <div className="announce-inner">
        {banner.eyebrow && (
          <span className="announce-eyebrow">{banner.eyebrow}</span>
        )}
        <span className="announce-body">{banner.body}</span>
        {banner.ctaText && banner.ctaHref && (
          <Link className="announce-cta" href={banner.ctaHref}>
            {banner.ctaText} <span aria-hidden="true">→</span>
          </Link>
        )}
        <button
          type="button"
          className="announce-close"
          onClick={dismiss}
          aria-label="Dismiss announcement"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M3 3l8 8M3 11 11 3" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
      </div>
    </div>
  );
}
