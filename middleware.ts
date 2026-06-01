/**
 * Edge middleware.
 *
 * Phase 6 (Shopify Customer Account API migration):
 *   - /account/* requires a sealed iron-session cookie. We only check
 *     presence at the edge; the actual access token (and its expiry) is
 *     validated inside the page or route handler via
 *     `getCustomerAccessTokenReadOnly` / `…InRouteHandler`. Decoding the
 *     iron-session payload here would require importing `iron-session`
 *     into the Edge runtime — fragile, and the presence check is enough
 *     to bounce anonymous users to /api/auth/login.
 *   - /admin/* is retained for now but will be replaced by a redirect to
 *     the Shopify Admin dashboard in Phase 9. Until then we 404 anything
 *     under /admin that isn't the legacy login screen — Shopify Admin is
 *     the source of truth, so we don't expose a parallel surface.
 */

import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'aneira_session';
const ADMIN_PREFIX = '/admin';
const ADMIN_LOGIN = '/admin/auth/login';
const ACCOUNT_PREFIX = '/account';
const LOGIN_PATH = '/api/auth/login';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/auth') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const isAdmin = pathname.startsWith(ADMIN_PREFIX) && pathname !== ADMIN_LOGIN;
  const isAccount = pathname.startsWith(ACCOUNT_PREFIX);

  if (!isAdmin && !isAccount) return NextResponse.next();

  const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;

  if (isAdmin) {
    // Admin surface deprecated — Shopify Admin replaces it. Until Phase 9,
    // refuse to disclose existence.
    return NextResponse.rewrite(new URL('/404', req.url));
  }

  if (isAccount) {
    if (!sessionCookie) {
      const url = new URL(LOGIN_PATH, req.url);
      url.searchParams.set('returnTo', pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/account/:path*'],
};
