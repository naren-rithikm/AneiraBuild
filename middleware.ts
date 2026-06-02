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
 *   - /admin/* — Shopify Admin is the source of truth, so we 404 anything
 *     under /admin to avoid exposing a parallel surface. Phase 9 will
 *     swap this for an outright redirect to admin.shopify.com.
 *
 * Matcher (see export below) is scoped to /admin/* and /account/* only —
 * middleware is not invoked for any other path.
 */

import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'aneira_session';
const ADMIN_PREFIX = '/admin';
const ACCOUNT_PREFIX = '/account';
const LOGIN_PATH = '/api/auth/login';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isAdmin = pathname.startsWith(ADMIN_PREFIX);
  const isAccount = pathname.startsWith(ACCOUNT_PREFIX);

  if (isAdmin) {
    // No parallel admin surface — Shopify Admin replaces it.
    return NextResponse.rewrite(new URL('/404', req.url));
  }

  if (isAccount) {
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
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
