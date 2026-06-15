import 'server-only';
import { headers } from 'next/headers';

/**
 * Resolve the requester's IP for rate-limiting and audit-log
 * attribution. Header preference is platform-trusted FIRST, so an
 * attacker can't forge `x-real-ip` or the leftmost `x-forwarded-for`
 * entry to rotate around a per-IP throttle.
 *
 *   1. `x-vercel-forwarded-for` — Vercel sets this from the TCP socket
 *      and OVERWRITES any client-supplied value. The single canonical
 *      header on Vercel; if present, trust it absolutely.
 *
 *   2. `x-real-ip` — populated by Vercel and most reverse proxies from
 *      the connection. On non-Vercel deployments behind a trusted
 *      proxy it's still the right answer; on misconfigured deploys it
 *      can be client-supplied, so prefer (1) when both are present.
 *
 *   3. `x-forwarded-for` leftmost — RFC 7239 originating-client.
 *      Spoofable by default; only used in local dev where neither (1)
 *      nor (2) is set.
 */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const vercel = h.get('x-vercel-forwarded-for');
  if (vercel && vercel.trim().length > 0) {
    // Vercel uses CSV when chaining proxies; first entry is the client.
    const first = vercel.split(',')[0]?.trim();
    if (first) return first;
  }
  const real = h.get('x-real-ip');
  if (real && real.trim().length > 0) return real.trim();
  const xff = h.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'anonymous';
}
