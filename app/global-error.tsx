'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

/**
 * App-shell-level error boundary. Catches errors thrown before / during
 * RootLayout render. Must include its own <html> + <body> because the shell
 * itself failed.
 */
export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: '40px',
          background: '#FAF7F2',
          color: '#1A1A1A',
          fontFamily:
            'Inter, -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
          textAlign: 'center'
        }}
      >
        <div style={{ maxWidth: 560 }}>
          <span
            style={{
              display: 'inline-block',
              fontSize: 11,
              letterSpacing: '0.32em',
              textTransform: 'uppercase',
              color: '#6B6B6B',
              marginBottom: 24,
              fontWeight: 500
            }}
          >
            We're sorry
          </span>
          <h1
            style={{
              fontFamily: 'Cormorant Garamond, Georgia, serif',
              fontWeight: 300,
              fontSize: 'clamp(40px, 6vw, 76px)',
              lineHeight: 1.05,
              color: '#334F65',
              margin: 0,
              marginBottom: 24,
              letterSpacing: '-0.01em'
            }}
          >
            The atelier is briefly closed.
          </h1>
          <p
            style={{
              fontSize: 16,
              lineHeight: 1.7,
              color: '#6B6B6B',
              marginBottom: 36
            }}
          >
            Reload the page, or message us on WhatsApp at +91 90000 00000.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 12,
              height: 48,
              padding: '0 24px',
              fontSize: 13,
              fontWeight: 500,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              border: '1px solid #334F65',
              background: '#334F65',
              color: '#FAF7F2',
              cursor: 'pointer'
            }}
          >
            Reload
          </button>
          {error.digest && (
            <p
              style={{
                marginTop: 32,
                fontSize: 11,
                color: '#6B6B6B',
                letterSpacing: '0.16em'
              }}
            >
              REFERENCE · {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
