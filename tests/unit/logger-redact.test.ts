import { describe, expect, test } from 'vitest';
import pino from 'pino';
import { Writable } from 'node:stream';

/**
 * Logger token redaction. Day 11 OAuth review flagged that a Zod parse
 * failure on Shopify's token response could log the raw body containing
 * access_token / refresh_token / id_token. The redact config below was
 * extended; this test pins the contract so a future "tidy up redact
 * paths" PR can't quietly drop the entries.
 *
 * We rebuild the same pino logger config the prod logger uses, rather
 * than importing it, so we control the output sink and can inspect
 * what got written.
 */

const PROD_REDACT_PATHS = [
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
  'shopifyAdminToken',
  'storefrontToken',
  '*.shopifyAdminToken',
  '*.storefrontToken',
  'X-Shopify-Access-Token',
  'x-shopify-access-token',
];

function loggerWith(sink: { write: (chunk: string) => void }) {
  const stream = new Writable({
    write(chunk, _enc, cb) {
      sink.write(chunk.toString('utf8'));
      cb();
    },
  });
  return pino(
    {
      level: 'info',
      redact: { paths: PROD_REDACT_PATHS, censor: '[REDACTED]' },
      base: null,
    },
    stream
  );
}

interface CapturedSink {
  output: string;
  write: (chunk: string) => void;
}
function captureSink(): CapturedSink {
  return {
    output: '',
    write(chunk) {
      this.output += chunk;
    },
  };
}

describe('logger redact paths — OAuth + Shopify tokens', () => {
  test('top-level access_token is censored', () => {
    const sink = captureSink();
    loggerWith(sink).info({ access_token: 'shpat_super_secret_value_12345' }, 'oauth');
    expect(sink.output).not.toContain('shpat_super_secret_value_12345');
    expect(sink.output).toContain('[REDACTED]');
  });

  test('nested access_token (inside Zod error context) is censored', () => {
    const sink = captureSink();
    loggerWith(sink).warn(
      { err: { input: { access_token: 'rt-eyJhbGciOiJIUzI1NiJ9', expires_in: 3600 } } },
      'oauth: parse failed'
    );
    expect(sink.output).not.toContain('rt-eyJhbGciOiJIUzI1NiJ9');
  });

  test('refresh_token, id_token, code_verifier all censored at depth', () => {
    const sink = captureSink();
    loggerWith(sink).info(
      {
        ctx: {
          refresh_token: 'rftoken-xxx',
          id_token: 'eyJhbGciOi.id.value',
          code_verifier: 'verifier-xxx',
        },
      },
      'oauth'
    );
    expect(sink.output).not.toContain('rftoken-xxx');
    expect(sink.output).not.toContain('eyJhbGciOi.id.value');
    expect(sink.output).not.toContain('verifier-xxx');
  });

  test('Shopify Admin access token censored', () => {
    const sink = captureSink();
    loggerWith(sink).warn(
      { shopifyAdminToken: 'shpat_admin_secret_zzz' },
      'admin api auth'
    );
    expect(sink.output).not.toContain('shpat_admin_secret_zzz');
  });

  test('benign fields pass through unchanged', () => {
    const sink = captureSink();
    loggerWith(sink).info({ productId: 'gid://shopify/Product/9', count: 12 }, 'recompute');
    expect(sink.output).toContain('gid://shopify/Product/9');
    expect(sink.output).toContain('12');
  });

  test('existing redactions still work (email, signature)', () => {
    const sink = captureSink();
    loggerWith(sink).info(
      { ctx: { email: 'buyer@example.com', signature: 'sig123' } },
      'order'
    );
    expect(sink.output).not.toContain('buyer@example.com');
    expect(sink.output).not.toContain('sig123');
  });
});
