/**
 * Edge middleware.
 *
 *   /account/* — requires the sealed Shopify customer iron-session cookie.
 *     Edge does presence-only; the layout (`app/account/layout.tsx`) does
 *     the deep verify via `getCustomerAccessTokenReadOnly`.
 *
 *   /admin/* — requires the admin JWT cookie in production.
 *     In dev (`NODE_ENV !== 'production'`) the gate is OFF — the floating
 *     Admin launcher on the storefront opens the panel without a password.
 *     Production keeps the strict bcrypt path from Stage 1.
 *
 * The matcher (export below) is scoped to /admin/* and /account/* only —
 * middleware is not invoked for any other path.
 */

import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'aneira_session';
const ADMIN_COOKIE = 'aneira_admin';
const ADMIN_PREFIX = '/admin';
const ADMIN_LOGIN = '/admin/login';
const ACCOUNT_PREFIX = '/account';
const LOGIN_PATH = '/api/auth/login';

const IS_PROD = process.env.NODE_ENV === 'production';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isAdmin = pathname.startsWith(ADMIN_PREFIX);
  const isAccount = pathname.startsWith(ACCOUNT_PREFIX);

  if (isAdmin) {
    if (pathname === ADMIN_LOGIN) return NextResponse.next();
    // Dev: skip the cookie gate entirely. The layout still renders the shell;
    // operators can iterate without hitting the login form.
    if (!IS_PROD) return NextResponse.next();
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
  matcher: ['/admin/:path*', '/account/:path*']
};
