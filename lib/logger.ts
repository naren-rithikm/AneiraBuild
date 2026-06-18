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
  // OAuth + Shopify tokens. Day 11 audit flagged that a Zod parse
  // failure on a malformed token response would log the raw Shopify
  // body — these paths censor any token field that leaks into the
  // error context. pino redact wildcards do NOT recurse, so we list
  // each plausible depth (up to 3 levels — typical Zod error nesting
  // is `err.input.access_token` which is 3 deep from the log root).
  'access_token',
  'refresh_token',
  'id_token',
  'code_verifier',
  '*.access_token',
  '*.refresh_token',
  '*.id_token',
  '*.code_verifier',
  '*.*.access_token',
  '*.*.refresh_token',
  '*.*.id_token',
  '*.*.code_verifier',
  '*.*.*.access_token',
  '*.*.*.refresh_token',
  '*.*.*.id_token',
  // Shopify Admin + Storefront tokens that could end up in error context.
  'shopifyAdminToken',
  'storefrontToken',
  '*.shopifyAdminToken',
  '*.storefrontToken',
  'X-Shopify-Access-Token',
  'x-shopify-access-token',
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
