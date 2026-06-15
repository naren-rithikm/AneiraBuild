import 'server-only';
import { headers } from 'next/headers';

/**
 * Resolve the requester's IP address for rate-limiting and audit-log
 * attribution.
 *
 * Vercel (and similar reverse proxies) set `x-real-ip` from the actual
 * TCP socket. Unlike `x-forwarded-for`, that header is NOT user-supplied,
 * so a request can't spoof it to bypass per-IP throttles or poison the
 * audit trail. Prefer it.
 *
 * `x-forwarded-for` is only used as a fallback for local dev or hosts
 * that don't terminate at Vercel. The leftmost entry is the originating
 * client per RFC 7239 — but it is client-supplied and trivially spoofed,
 * so treat it as a hint, never a security boundary.
 */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const real = h.get('x-real-ip');
  if (real && real.trim().length > 0) return real.trim();
  const xff = h.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'anonymous';
}
