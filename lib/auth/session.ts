/**
 * Iron-session-sealed customer session cookie + token refresh.
 *
 * Contract:
 *   - `getSession()`                 — read the sealed cookie. Safe in RSCs.
 *   - `getCustomerAccessTokenReadOnly()` — returns the current access token if
 *     not expired; never mutates the cookie. SAFE IN SERVER COMPONENTS.
 *   - `getCustomerAccessTokenInRouteHandler()` — refreshes if within 5 min of
 *     expiry. MUTATES the cookie via `session.save()`. ONLY call from Route
 *     Handlers, Server Actions, or Middleware. Throws inside Server Components
 *     because `cookies().set()` is not allowed there in Next 14.
 *   - `destroySession()`            — wipes the cookie. Same constraint as above.
 *
 * Refresh hardening (per Phase-2 review BL-03):
 *   1. Single-flight per session via in-process Promise map keyed on the
 *      sealed cookie value. Two concurrent calls produce ONE network request
 *      and share its result. Shopify rotates refresh tokens on use, so a
 *      naive double-POST would invalidate the rotated token and log the user
 *      out mid-page.
 *   2. Token response Zod-validated. Malformed body destroys the session
 *      rather than poisoning `expiresAt` with NaN.
 *   3. 4xx (`invalid_grant` family) destroys session; 5xx keeps session and
 *      returns the current access token (transient upstream blip should not
 *      log the user out).
 */

import 'server-only';
import { cookies } from 'next/headers';
import { getIronSession, type IronSession, type SessionOptions } from 'iron-session';
import { z } from 'zod';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { getOpenIdConfig } from '@/lib/shopify/customer-discovery';

export type CustomerSessionData = {
  accessToken?: string;
  refreshToken?: string;
  idToken?: string;
  expiresAt?: number;
  customerId?: string;
  oauth?: {
    state: string;
    codeVerifier: string;
    nonce?: string;
    returnTo?: string;
  };
};

const SESSION_COOKIE = 'aneira_session';
const REFRESH_THRESHOLD_MS = 5 * 60 * 1000;

const sessionOptions: SessionOptions = {
  password: env.IRON_SESSION_PASSWORD,
  cookieName: SESSION_COOKIE,
  cookieOptions: {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  },
};

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  expires_in: z.number().int().positive(),
});

const refreshPromises = new Map<string, Promise<string | null>>();

export async function getSession(): Promise<IronSession<CustomerSessionData>> {
  return getIronSession<CustomerSessionData>(await cookies(), sessionOptions);
}

/** Wipe the session. Must be called from a Route Handler / Server Action / Middleware. */
export async function destroySession(): Promise<void> {
  const session = await getSession();
  session.destroy();
}

/**
 * Read-only access-token getter. Returns the current token if it is set AND
 * not within the refresh window. Returns null if expired (caller should
 * redirect to login or trigger a refresh via a Route Handler).
 *
 * Safe inside a React Server Component.
 */
export async function getCustomerAccessTokenReadOnly(): Promise<string | null> {
  const session = await getSession();
  if (!session.accessToken || !session.expiresAt) return null;
  // Return the token until it has ACTUALLY expired. The 5-min refresh
  // window only matters to the route-handler/server-action path that can
  // mutate the cookie; RSCs just want to know whether a request is
  // worth dispatching.
  if (session.expiresAt - Date.now() <= 0) return null;
  return session.accessToken;
}

/**
 * Mutating access-token getter. Refreshes if within the refresh window.
 * Must run inside a Route Handler / Server Action / Middleware — Next.js 14
 * forbids `cookies().set()` from Server Components.
 */
export async function getCustomerAccessTokenInRouteHandler(): Promise<string | null> {
  const session = await getSession();
  return refreshAccessTokenIfNeeded(session);
}

export async function refreshAccessTokenIfNeeded(
  session: IronSession<CustomerSessionData>
): Promise<string | null> {
  if (!session.accessToken || !session.refreshToken || !session.expiresAt) {
    return session.accessToken ?? null;
  }
  if (session.expiresAt - Date.now() > REFRESH_THRESHOLD_MS) {
    return session.accessToken;
  }

  const flightKey = session.refreshToken;
  const inflight = refreshPromises.get(flightKey);
  if (inflight) return inflight;

  const promise = performRefresh(session, flightKey).finally(() => {
    refreshPromises.delete(flightKey);
  });
  refreshPromises.set(flightKey, promise);
  return promise;
}

async function performRefresh(
  session: IronSession<CustomerSessionData>,
  flightKey: string
): Promise<string | null> {
  const previousToken = session.accessToken ?? null;
  let openId;
  try {
    openId = await getOpenIdConfig();
  } catch (err) {
    logger.warn({ err }, 'session: OpenID discovery failed during refresh');
    return previousToken;
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
    refresh_token: flightKey,
  });

  let res: Response;
  try {
    res = await fetch(openId.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    });
  } catch (err) {
    logger.warn({ err }, 'session: token refresh network error — keeping session');
    return previousToken;
  }

  if (!res.ok) {
    if (res.status >= 500) {
      logger.warn(
        { status: res.status },
        'session: refresh upstream 5xx — keeping session, returning current token'
      );
      return previousToken;
    }
    logger.info(
      { status: res.status },
      'session: refresh got 4xx — destroying session'
    );
    session.destroy();
    return null;
  }

  let rawJson: unknown;
  try {
    rawJson = await res.json();
  } catch (err) {
    logger.warn({ err }, 'session: token response was not JSON — destroying session');
    session.destroy();
    return null;
  }

  const parsed = TokenResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    logger.warn(
      { issues: parsed.error.issues },
      'session: token response malformed — destroying session'
    );
    session.destroy();
    return null;
  }

  session.accessToken = parsed.data.access_token;
  if (parsed.data.refresh_token) session.refreshToken = parsed.data.refresh_token;
  if (parsed.data.id_token) session.idToken = parsed.data.id_token;
  session.expiresAt = Date.now() + parsed.data.expires_in * 1000;
  await session.save();
  return session.accessToken;
}

/** Internal — for tests only. Clears the in-process refresh-flight map. */
export function __resetRefreshFlights(): void {
  refreshPromises.clear();
}
