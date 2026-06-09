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
 *   - /admin/* — custom content admin. Requires the `aneira_admin` cookie
 *     (a signed JWT, set by /admin/login). The edge only checks presence;
 *     the signature is verified in the admin layout (lib/cms/auth). The
 *     /admin/login page itself is always reachable.
 *
 * Matcher (see export below) is scoped to /admin/* and /account/* only —
 * middleware is not invoked for any other path.
 */

import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'aneira_session';
const ADMIN_COOKIE = 'aneira_admin';
const ADMIN_PREFIX = '/admin';
const ADMIN_LOGIN = '/admin/login';
const ACCOUNT_PREFIX = '/account';
const LOGIN_PATH = '/api/auth/login';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isAdmin = pathname.startsWith(ADMIN_PREFIX);
  const isAccount = pathname.startsWith(ACCOUNT_PREFIX);

  if (isAdmin) {
    if (pathname === ADMIN_LOGIN) return NextResponse.next();
    const adminCookie = req.cookies.get(ADMIN_COOKIE)?.value;
    if (!adminCookie) {
      const url = new URL(ADMIN_LOGIN, req.url);
      url.searchParams.set('returnTo', pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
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
