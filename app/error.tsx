'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export default function ErrorBoundary({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Sentry / PostHog wire-up lands in Stage 3.6. For now, surface the
    // digest so dev logs have something searchable.
    if (error.digest) {
      console.error(`[error.tsx] digest=${error.digest}`, error);
    } else {
      console.error('[error.tsx]', error);
    }
  }, [error]);

  return (
    <div className="brand-bleed">
      <div className="brand-bleed-inner">
        <span className="brand-bleed-eyebrow">Something quiet went wrong</span>
        <h1 className="brand-bleed-title">
          The atelier had a <em>moment</em>.
        </h1>
        <p className="brand-bleed-copy">
          Please try again. If this persists, the concierge can help directly
          via WhatsApp or email — every order matters more than the form.
        </p>
        <div className="brand-bleed-actions">
          <button className="btn btn--primary" onClick={reset} type="button">
            Try again <span className="arrow" aria-hidden="true">→</span>
          </button>
          <Link className="btn btn--secondary" href="/">
            Return Home
          </Link>
        </div>
        {error.digest && (
          <p style={{ marginTop: 32, fontSize: 11, color: 'var(--muted)', letterSpacing: '0.16em' }}>
            REFERENCE · {error.digest}
          </p>
        )}
      </div>
    </div>
  );
}
