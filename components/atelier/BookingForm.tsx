'use client';

import { useState, useTransition } from 'react';
import { submitBookingAction } from '@/actions/booking';

export default function BookingForm() {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  // Audit B3 — selected state was driven by CSS `:has(input:checked)`
  // which Safari pre-15.4 / Firefox <121 do not support. Tracking the
  // selected visit-type in component state lets us apply a `.checked`
  // class to the label directly — works on every browser.
  const [visitType, setVisitType] = useState<'in-store' | 'video-call' | 'home-visit'>('in-store');

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const input = Object.fromEntries(fd) as Record<string, string>;
    startTransition(async () => {
      const result = await submitBookingAction(input);
      if (result.ok) {
        setStatus('sent');
        setError(null);
        form.reset();
      } else {
        setStatus('error');
        setError(result.error);
      }
    });
  };

  return (
    <form className="booking-form" onSubmit={onSubmit}>
      <fieldset>
        <legend>Visit type</legend>
        <div className="visit-type-row">
          <label className={visitType === 'in-store' ? 'checked' : undefined}>
            <input
              type="radio"
              name="visitType"
              value="in-store"
              checked={visitType === 'in-store'}
              onChange={() => setVisitType('in-store')}
              required
            />{' '}
            In-store
          </label>
          <label className={visitType === 'video-call' ? 'checked' : undefined}>
            <input
              type="radio"
              name="visitType"
              value="video-call"
              checked={visitType === 'video-call'}
              onChange={() => setVisitType('video-call')}
            />{' '}
            Video call
          </label>
          <label className={visitType === 'home-visit' ? 'checked' : undefined}>
            <input
              type="radio"
              name="visitType"
              value="home-visit"
              checked={visitType === 'home-visit'}
              onChange={() => setVisitType('home-visit')}
            />{' '}
            Home visit
          </label>
        </div>
      </fieldset>
      <label>
        Name
        <input
          name="name"
          type="text"
          required
          minLength={2}
          maxLength={120}
          autoComplete="name"
        />
      </label>
      <label>
        Email
        <input name="email" type="email" required maxLength={160} autoComplete="email" />
      </label>
      <label>
        Phone
        <input
          name="phone"
          type="tel"
          required
          minLength={6}
          maxLength={40}
          autoComplete="tel"
        />
      </label>
      <label>
        Preferred date & time
        <input name="preferredDate" type="datetime-local" required />
      </label>
      <label>
        Pincode (for home visit, optional)
        <input
          name="pincode"
          type="text"
          pattern="\d{6}"
          maxLength={6}
          inputMode="numeric"
          autoComplete="postal-code"
        />
      </label>
      <label>
        Piece of interest (optional)
        <input name="pieceInterest" type="text" maxLength={200} />
      </label>
      <label>
        Notes (optional)
        <textarea name="notes" maxLength={2000} rows={4} />
      </label>
      {/* Honeypot — hidden. */}
      <label className="contact-honeypot" aria-hidden="true">
        Website
        <input name="website" type="text" tabIndex={-1} autoComplete="off" />
      </label>
      <button type="submit" disabled={pending} className="btn btn--primary">
        {pending ? 'Sending…' : 'Request viewing'}
      </button>
      {/* Audit A2 — status messages must announce to assistive tech. */}
      {status === 'sent' && (
        <p className="contact-status sent" role="alert" aria-live="polite">
          Thank you — we'll confirm your viewing within 24 hours.
        </p>
      )}
      {status === 'error' && error && (
        <p className="contact-status error" role="alert" aria-live="assertive">
          {error}
        </p>
      )}
    </form>
  );
}
