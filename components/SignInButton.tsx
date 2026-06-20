/**
 * Sign-in CTA in the top nav.
 *
 * Renders a plain <a> instead of next/link's <Link>. Reason: the href
 * is `/api/auth/login`, which is a route HANDLER (not a page) that
 * 307-redirects to Shopify's hosted OAuth flow. Wrapping it in <Link>
 * makes Next's router try to hydrate / prefetch an RSC payload for a
 * route that has none, causing a 2-3 second hesitation between click
 * and the browser navigation actually firing. Plain <a> is faster
 * AND a more honest signal to assistive tech that the click leaves
 * the SPA. See operator audit 2026-06-19.
 */
export default function SignInButton() {
  return (
    <a href="/api/auth/login" className="nav-sign-in" aria-label="Sign in">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="9" cy="6" r="3.5" stroke="currentColor" strokeWidth="1.2" />
        <path d="M2 17c0-3.5 3-6 7-6s7 2.5 7 6" stroke="currentColor" strokeWidth="1.2" />
      </svg>
      <span>Sign in</span>
    </a>
  );
}
