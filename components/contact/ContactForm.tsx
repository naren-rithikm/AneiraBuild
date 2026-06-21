'use client';

import { useState, useTransition } from 'react';
import { submitContactAction } from '@/actions/contact';

export default function ContactForm() {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const input = Object.fromEntries(fd) as Record<string, string>;
    startTransition(async () => {
      const result = await submitContactAction(input);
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
    <form className="contact-form" onSubmit={onSubmit}>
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
        Phone (optional)
        <input name="phone" type="tel" maxLength={40} autoComplete="tel" />
      </label>
      <label>
        Subject
        <input name="subject" type="text" required minLength={2} maxLength={160} />
      </label>
      <label>
        Message
        <textarea name="message" required minLength={10} maxLength={4000} rows={6} />
      </label>
      {/* Honeypot — hidden, must stay empty. */}
      <label className="contact-honeypot" aria-hidden="true">
        Website
        <input name="website" type="text" tabIndex={-1} autoComplete="off" />
      </label>
      <button type="submit" disabled={pending} className="btn btn--primary">
        {pending ? 'Sending…' : 'Send message'}
      </button>
      {/* Audit A2 — status messages must announce to assistive tech.
          role=alert + aria-live=polite (WCAG 4.1.3 Status Messages). */}
      {status === 'sent' && (
        <p className="contact-status sent" role="alert" aria-live="polite">
          Thank you — we'll respond within 24 hours.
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
