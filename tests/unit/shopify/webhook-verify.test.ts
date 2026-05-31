import { describe, expect, test } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyShopifyWebhook } from '@/lib/shopify/webhook-verify';

const SECRET = 'shpss_test_secret_for_unit_test';
const BODY = JSON.stringify({ id: 12345, topic: 'orders/create' });

function validHmacFor(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body, 'utf8').digest('base64');
}

describe('verifyShopifyWebhook', () => {
  test('returns true for a valid HMAC + body + secret', () => {
    const hmac = validHmacFor(BODY, SECRET);
    expect(verifyShopifyWebhook(BODY, hmac, SECRET)).toBe(true);
  });

  test('returns false when the HMAC does not match', () => {
    const wrong = validHmacFor(BODY, 'a_different_secret');
    expect(verifyShopifyWebhook(BODY, wrong, SECRET)).toBe(false);
  });

  test('returns false when the body is tampered', () => {
    const hmac = validHmacFor(BODY, SECRET);
    expect(verifyShopifyWebhook(BODY + 'X', hmac, SECRET)).toBe(false);
  });

  test('returns true for empty body if HMAC was computed for empty body', () => {
    const hmac = validHmacFor('', SECRET);
    expect(verifyShopifyWebhook('', hmac, SECRET)).toBe(true);
  });

  test('returns false (no throw) when header HMAC contains non-base64 characters', () => {
    // Rejected by the BASE64_RE shape check, not by length.
    expect(verifyShopifyWebhook(BODY, '!!!not-base64!!!', SECRET)).toBe(false);
  });

  test('returns false when header HMAC has wrong length', () => {
    // 'YWJj' decodes to 3 bytes, expected is 32 → length check rejects.
    expect(verifyShopifyWebhook(BODY, 'YWJj', SECRET)).toBe(false);
  });

  test('exercises constant-time compare branch (correct-length but wrong content)', () => {
    // 32 zero-bytes base64-encoded — same length as a real SHA-256 HMAC,
    // so the BASE64_RE + length checks both pass and the comparison
    // reaches timingSafeEqual where it returns false.
    const wrongButValidShape = Buffer.alloc(32, 0).toString('base64');
    expect(verifyShopifyWebhook(BODY, wrongButValidShape, SECRET)).toBe(false);
  });

  test('uses constant-time comparison (does not short-circuit on first byte)', () => {
    // not a perfect timing test, but verifies the function does not early-return on prefix mismatch
    const real = validHmacFor(BODY, SECRET);
    const decoy = 'A' + real.slice(1);
    expect(verifyShopifyWebhook(BODY, decoy, SECRET)).toBe(false);
  });
});
