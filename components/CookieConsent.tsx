'use client';

import { useEffect, useRef, useState } from 'react';
import { readConsent, writeConsent } from '@/lib/analytics/consent';

/**
 * Cookie consent BANNER (not a modal). It does not block the page —
 * the customer can still browse, scroll, and use nav while it's open.
 * That's why `aria-modal` is intentionally absent and the role is
 * `region`, not `dialog`. ARIA-APG guidance: a dialog blocks; a banner
 * doesn't.
 *
 * Keyboard:
 *   Esc → "Essential only" (same as `deny`). Esc on a non-modal is a
 *         courtesy shortcut, not a requirement.
 *
 * Focus management: when the banner appears, focus moves to the
 * primary action ("Accept analytics") so a keyboard user reaches it
 * without tabbing through the entire page. The previous focus is
 * restored on dismiss.
 */
export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const primaryBtnRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (readConsent() === 'unknown') {
      const t = setTimeout(() => setVisible(true), 800); // small delay so it doesn't fight LCP
      return () => clearTimeout(t);
    }
  }, []);

  // Audit M3 — when the banner is visible, the bottom-right WhatsApp
  // float can stack into the banner's vertical strip on short
  // landscape viewports. A body class lets globals.css translate the
  // float upward (out of collision) while the banner is open.
  useEffect(() => {
    if (!visible) return;
    document.body.classList.add('cookie-consent-visible');
    return () => document.body.classList.remove('cookie-consent-visible');
  }, [visible]);

  // On show: snapshot the previously-focused element, then move focus
  // to the primary button so a keyboard user can decide in one keystroke.
  useEffect(() => {
    if (!visible) return;
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      lastFocusedRef.current = document.activeElement;
    }
    requestAnimationFrame(() => primaryBtnRef.current?.focus());
  }, [visible]);

  // Esc shortcut → same as deny.
  useEffect(() => {
    if (!visible) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        deny();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  const restoreFocus = () => {
    lastFocusedRef.current?.focus?.();
    lastFocusedRef.current = null;
  };

  const grant = () => {
    writeConsent('granted');
    setVisible(false);
    restoreFocus();
    // Force reload to re-init PostHog (small cost; only happens once)
    window.location.reload();
  };
  const deny = () => {
    writeConsent('denied');
    setVisible(false);
    restoreFocus();
  };

  return (
    <div
      className="cookie-consent"
      role="region"
      aria-label="Cookie consent"
      aria-live="polite"
    >
      <div className="cookie-consent-inner">
        <div className="cookie-consent-copy">
          We use minimal cookies for cart + account. With your consent, we also use{' '}
          <strong>PostHog</strong> to understand how customers use the site (no third-party advertising). Read our <a href="/cookies">cookie policy</a>.
        </div>
        <div className="cookie-consent-actions">
          <button type="button" className="btn btn--secondary" onClick={deny}>
            Essential only
          </button>
          <button
            ref={primaryBtnRef}
            type="button"
            className="btn btn--primary"
            onClick={grant}
          >
            Accept analytics
          </button>
        </div>
      </div>
    </div>
  );
}
