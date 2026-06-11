import pino from 'pino';

const isDev = process.env.NODE_ENV === 'development';

const redactPaths = [
  'email',
  'phone',
  '*.email',
  '*.phone',
  '*.passwordHash',
  '*.codeHash',
  '*.signature',
  '*.razorpaySignature',
  'razorpaySignature',
  'card',
  'card.*',
  'authorization',
  'cookie',
  'set-cookie',
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

// NOTE: We intentionally do NOT use the `pino-pretty` worker-thread transport.
// Next.js bundles server code with webpack, which cannot resolve pino's worker
// entrypoint (`.next/server/vendor-chunks/lib/worker.js`), so any log call
// crashes the request with "Cannot find module ... worker.js". Plain pino
// writes structured JSON to stdout with no worker thread, which is bundler-safe.
// For pretty local logs, pipe through the CLI instead: `npm run dev | pino-pretty`.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? (isDev ? 'debug' : 'info'),
  redact: { paths: redactPaths, censor: '[REDACTED]' },
  base: { service: 'aneira' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export type Logger = typeof logger;
