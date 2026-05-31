import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Standard base64 alphabet (RFC 4648 §4). Shopify HMAC headers are base64,
// not base64url — they may contain `+`, `/`, and `=` padding.
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export function verifyShopifyWebhook(
  rawBody: string,
  hmacHeader: string,
  secret: string
): boolean {
  // Reject obviously malformed headers up-front. Node's Buffer.from(str, 'base64')
  // silently ignores non-base64 chars and returns a possibly-shorter buffer,
  // so an explicit shape check avoids a silently-wrong constant-time compare.
  if (!BASE64_RE.test(hmacHeader)) return false;

  const expected = createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest();
  const received = Buffer.from(hmacHeader, 'base64');

  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}
