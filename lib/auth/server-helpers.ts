import 'server-only';
import { redirect } from 'next/navigation';
import {
  getSession,
  getCustomerAccessTokenReadOnly,
  refreshAccessTokenIfNeeded,
} from './session';
import { CustomerApiUnauthorized } from '@/lib/shopify/customer-api';

/**
 * Read the access token for use in a server component. Triggers refresh
 * if the token is expired. Returns null when the user is not signed in.
 *
 * NEVER throws on 401 from the API — caller handles via try/catch and
 * redirects to login.
 */
export async function getValidAccessToken(): Promise<string | null> {
  const token = await getCustomerAccessTokenReadOnly();
  if (!token) return null;
  const session = await getSession();
  if (!session.accessToken) return null;
  const fresh = await refreshAccessTokenIfNeeded(session);
  return fresh ?? token;
}

/**
 * For account pages: read session, redirect to /api/auth/login if not
 * signed in. Returns the valid access token. Wraps the common boilerplate.
 */
export async function requireCustomerToken(): Promise<string> {
  const token = await getValidAccessToken();
  if (!token) redirect('/api/auth/login');
  return token;
}

/**
 * Run a Customer API call; on 401 (token rejected mid-request), destroy
 * session and redirect to login. Other errors propagate.
 */
export async function withCustomerAuth<T>(
  fn: (token: string) => Promise<T>,
): Promise<T> {
  const token = await requireCustomerToken();
  try {
    return await fn(token);
  } catch (err) {
    if (err instanceof CustomerApiUnauthorized) {
      // Session got revoked or refresh failed silently — bounce to login.
      const { destroySession } = await import('./session');
      await destroySession();
      redirect('/api/auth/login');
    }
    throw err;
  }
}
