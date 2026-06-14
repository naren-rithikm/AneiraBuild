'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

export default function ErrorBoundary({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface to Sentry (no-op when DSN unset). Keep the console line for
    // dev parity so the digest is still searchable in local logs.
    Sentry.captureException(error);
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
