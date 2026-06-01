/**
 * Validates the `returnTo` query parameter on /api/auth/login so login flow
 * can't be tricked into open-redirecting to an external origin.
 *
 * Rules:
 *   - single leading slash
 *   - no second slash (protocol-relative URLs)
 *   - no backslash (some browsers normalise to forward slash)
 *   - length capped (defends against log-flooding via mile-long redirect URLs)
 */

const MAX_RETURN_TO = 512;
const RETURN_TO_RE = /^\/[^/\\]/;

export function safeReturnTo(raw: string | null | undefined): string {
  if (!raw) return '/account';
  if (!RETURN_TO_RE.test(raw)) return '/account';
  if (raw.length > MAX_RETURN_TO) return '/account';
  return raw;
}
