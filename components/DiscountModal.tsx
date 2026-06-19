'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { subscribeNewsletterAction } from '@/actions/newsletter';

type Status = 'hidden' | 'visible' | 'success' | 'dismissed';

const DISMISS_KEY = 'aneira.discountDismissed';

export default function DiscountModal() {
  const [status, setStatus] = useState<Status>('hidden');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, startSubmit] = useTransition();
  const dismissedRef = useRef(false);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem(DISMISS_KEY)) {
      dismissedRef.current = true;
      setStatus('dismissed');
      return;
    }
    const show = () => {
      if (dismissedRef.current) return;
      setStatus((s) => (s === 'hidden' ? 'visible' : s));
    };

    // FLAG-18: tighten triggers — require scroll past 65% AND age > 10s.
    let scrollReady = false;
    let ageReady = false;
    const ageTimer = setTimeout(() => {
      ageReady = true;
      if (scrollReady) show();
    }, 10_000);

    const onScroll = () => {
      if (scrollReady || dismissedRef.current) return;
      const pct =
        (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight;
      if (pct > 0.65) {
        scrollReady = true;
        if (ageReady) show();
      }
    };

    const onMouseOut = (e: MouseEvent) => {
      if (dismissedRef.current) return;
      if (e.clientY <= 0 && !e.relatedTarget) show();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    if (window.matchMedia('(min-width: 768px)').matches) {
      document.addEventListener('mouseout', onMouseOut);
    }
    const fallbackTimer = setTimeout(show, 60_000);

    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('mouseout', onMouseOut);
      clearTimeout(ageTimer);
      clearTimeout(fallbackTimer);
    };
  }, []);

  // Body scroll lock + focus management.
  useEffect(() => {
    if (status === 'visible' || status === 'success') {
      document.body.classList.add('no-scroll');
      // Save the element that triggered the modal (most recent active focus).
      if (
        document.activeElement &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
      ) {
        lastFocusedRef.current = document.activeElement;
      }
      // Move focus inside the modal on open. Defer to next tick so the
      // input is mounted.
      if (status === 'visible') {
        requestAnimationFrame(() => {
          firstInputRef.current?.focus();
        });
      }
    } else {
      document.body.classList.remove('no-scroll');
      // Restore focus to the opener.
      lastFocusedRef.current?.focus?.();
      lastFocusedRef.current = null;
    }
  }, [status]);

  // ESC closes (local handler — global ESC in StoreProvider only handles drawers).
  useEffect(() => {
    if (status !== 'visible' && status !== 'success') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    if (status !== 'success') return;
    const t = setTimeout(() => {
      dismissedRef.current = true;
      setStatus('dismissed');
    }, 4500);
    return () => clearTimeout(t);
  }, [status]);

  const dismiss = () => {
    dismissedRef.current = true;
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {}
    setStatus('dismissed');
  };

  if (status === 'hidden' || status === 'dismissed') return null;

  return (
    <>
      <div className="overlay show" onClick={dismiss} />
      <div
        className="discount-modal show"
        role="dialog"
        aria-modal="true"
        aria-labelledby="discount-title"
      >
        <div className="discount-modal-grid">
          <div className="discount-modal-visual" aria-hidden="true" />
          <div className="discount-modal-content">
            <button
              className="discount-modal-close"
              onClick={dismiss}
              aria-label="Close"
              type="button"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M2 2l12 12M2 14 14 2" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
            {status === 'visible' ? (
              <>
                <span className="label">First Piece</span>
                <h3 id="discount-title">
                  10% lighter,
                  <br />
                  your <em>first piece</em>.
                </h3>
                <p className="discount-modal-lede">
                  Join the quiet list. We&apos;ll send first access to new collections, slow stories
                  from the atelier, and a code for 10% off your first piece.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setSubmitError(null);
                    startSubmit(async () => {
                      const r = await subscribeNewsletterAction({
                        email,
                        website,
                        source: 'discount-modal',
                      });
                      if (r.ok) {
                        setStatus('success');
                      } else {
                        setSubmitError(r.error);
                      }
                    });
                  }}
                >
                  <label htmlFor="dm-email" className="sr-only">
                    Email address
                  </label>
                  <input
                    id="dm-email"
                    ref={firstInputRef}
                    className="discount-modal-input"
                    type="email"
                    placeholder="Your email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                  />
                  <label htmlFor="dm-phone" className="sr-only">
                    Phone (optional)
                  </label>
                  <input
                    id="dm-phone"
                    className="discount-modal-input"
                    type="tel"
                    placeholder="Phone (optional)"
                    autoComplete="tel"
                    disabled={submitting}
                  />
                  {/* Honeypot — hidden from real users; bots will fill it
                      and the server action silently no-ops. */}
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    aria-hidden="true"
                    style={{ display: 'none' }}
                  />
                  <button
                    className="btn btn--primary"
                    type="submit"
                    disabled={submitting}
                  >
                    {submitting ? (
                      'Sending…'
                    ) : (
                      <>
                        Send My Code <span className="arrow" aria-hidden="true">→</span>
                      </>
                    )}
                  </button>
                  {submitError && (
                    <p
                      role="alert"
                      style={{
                        marginTop: 8,
                        color: '#b91c1c',
                        fontSize: 13,
                      }}
                    >
                      {submitError}
                    </p>
                  )}
                </form>
                <button className="discount-modal-no" type="button" onClick={dismiss}>
                  No thank you
                </button>
                <p className="discount-modal-fineprint">
                  One-time use · Valid 30 days · We never share your details.
                </p>
              </>
            ) : (
              <>
                <span className="label" style={{ color: 'var(--navy)' }}>
                  Welcome to the list
                </span>
                <h3 style={{ marginTop: 14 }}>
                  You&apos;re <em>in</em>.
                </h3>
                <p className="discount-modal-lede">
                  Your code{' '}
                  <strong
                    style={{
                      color: 'var(--navy)',
                      letterSpacing: '.18em',
                      fontFamily: 'var(--sans)',
                      fontSize: 14
                    }}
                  >
                    ANEIRA10
                  </strong>{' '}
                  is on its way to <strong style={{ color: 'var(--ink)' }}>{email}</strong>. Enjoy
                  10% off your first piece.
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
