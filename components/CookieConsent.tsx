'use client';

import { useEffect, useState } from 'react';
import { readConsent, writeConsent } from '@/lib/analytics/consent';

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (readConsent() === 'unknown') {
      const t = setTimeout(() => setVisible(true), 800); // small delay so it doesn't fight LCP
      return () => clearTimeout(t);
    }
  }, []);

  if (!visible) return null;

  const grant = () => {
    writeConsent('granted');
    setVisible(false);
    // Force reload to re-init PostHog (small cost; only happens once)
    window.location.reload();
  };
  const deny = () => {
    writeConsent('denied');
    setVisible(false);
  };

  return (
    <div className="cookie-consent" role="dialog" aria-label="Cookie consent">
      <div className="cookie-consent-inner">
        <div className="cookie-consent-copy">
          We use minimal cookies for cart + account. With your consent, we also use{' '}
          <strong>PostHog</strong> to understand how customers use the site (no third-party advertising). Read our <a href="/cookies">cookie policy</a>.
        </div>
        <div className="cookie-consent-actions">
          <button type="button" className="btn btn--secondary" onClick={deny}>
            Essential only
          </button>
          <button type="button" className="btn btn--primary" onClick={grant}>
            Accept analytics
          </button>
        </div>
      </div>
    </div>
  );
}
