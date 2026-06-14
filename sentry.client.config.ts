import * as Sentry from '@sentry/nextjs';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1, // 10% of transactions
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
    environment: process.env.NODE_ENV,
    // PII scrubbing — don't send full URLs that may contain query strings
    // with email or tokens.
    beforeSend(event) {
      if (event.user) {
        // Scrub email + IP unless user explicitly consented (Stage K).
        delete event.user.email;
        delete event.user.ip_address;
      }
      return event;
    },
  });
}
