/**
 * Token-refresh hardening regression tests (BL-03).
 *
 * We exercise `performRefresh` indirectly via `refreshAccessTokenIfNeeded`,
 * driving a faked iron-session object (we don't go through real cookies
 * because that would require Next.js request context). The test surface
 * is the in-memory single-flight map + fetch interactions.
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { IronSession } from 'iron-session';
import type { CustomerSessionData } from '@/lib/auth/session';

vi.mock('@/lib/shopify/customer-discovery', () => ({
  getOpenIdConfig: vi.fn(async () => ({
    issuer: 'https://aneira.myshopify.com',
    authorization_endpoint: 'https://aneira.myshopify.com/authorize',
    token_endpoint: 'https://shopify.com/00000000/auth/oauth/token',
    jwks_uri: 'https://shopify.com/00000000/jwks',
  })),
  __resetOpenIdConfigCache: vi.fn(),
}));

function fakeSession(
  overrides: Partial<CustomerSessionData> = {}
): IronSession<CustomerSessionData> {
  const data: CustomerSessionData = {
    accessToken: 'current-access-token',
    refreshToken: 'current-refresh-token',
    expiresAt: Date.now() + 2 * 60 * 1000, // 2 min — well within refresh window
    ...overrides,
  };
  return {
    ...data,
    save: vi.fn(async () => {}),
    destroy: vi.fn(() => {
      data.accessToken = undefined;
      data.refreshToken = undefined;
      data.idToken = undefined;
      data.expiresAt = undefined;
    }),
    updateConfig: vi.fn(),
  } as unknown as IronSession<CustomerSessionData>;
}

function tokenResponse(body: Record<string, unknown>, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

describe('refreshAccessTokenIfNeeded — happy path', () => {
  beforeEach(async () => {
    const { __resetRefreshFlights } = await import('@/lib/auth/session');
    __resetRefreshFlights();
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  test('short-circuits when token is well within validity window', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const session = fakeSession({ expiresAt: Date.now() + 60 * 60 * 1000 });
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');
    const token = await refreshAccessTokenIfNeeded(session);
    expect(token).toBe('current-access-token');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(session.save).not.toHaveBeenCalled();
  });

  test('refreshes when within 5min window and persists new token', async () => {
    const fetchSpy = vi.fn(async () =>
      tokenResponse({
        access_token: 'new-access-token',
        refresh_token: 'new-refresh-token',
        expires_in: 3600,
      })
    );
    vi.stubGlobal('fetch', fetchSpy);
    const session = fakeSession();
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');
    const token = await refreshAccessTokenIfNeeded(session);
    expect(token).toBe('new-access-token');
    expect(session.accessToken).toBe('new-access-token');
    expect(session.refreshToken).toBe('new-refresh-token');
    expect(session.save).toHaveBeenCalledTimes(1);
  });
});

describe('refreshAccessTokenIfNeeded — single-flight (BL-03 regression)', () => {
  beforeEach(async () => {
    const { __resetRefreshFlights } = await import('@/lib/auth/session');
    __resetRefreshFlights();
  });

  test('two concurrent refresh calls produce ONE network request', async () => {
    const fetchSpy = vi.fn(async () =>
      tokenResponse({
        access_token: 'rotated-token',
        refresh_token: 'rotated-refresh',
        expires_in: 3600,
      })
    );
    vi.stubGlobal('fetch', fetchSpy);

    const session = fakeSession();
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');

    // Start both before either await resolves — the second call must observe
    // the in-flight promise registered by the first and reuse it.
    const [ra, rb] = await Promise.all([
      refreshAccessTokenIfNeeded(session),
      refreshAccessTokenIfNeeded(session),
    ]);

    expect(ra).toBe('rotated-token');
    expect(rb).toBe('rotated-token');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe('refreshAccessTokenIfNeeded — failure modes', () => {
  beforeEach(async () => {
    const { __resetRefreshFlights } = await import('@/lib/auth/session');
    __resetRefreshFlights();
  });
  afterEach(() => vi.unstubAllGlobals());

  test('4xx destroys session and returns null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":"invalid_grant"}', { status: 400 }))
    );
    const session = fakeSession();
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');
    const token = await refreshAccessTokenIfNeeded(session);
    expect(token).toBeNull();
    expect(session.destroy).toHaveBeenCalledTimes(1);
  });

  test('5xx KEEPS session and returns current token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream down', { status: 502 }))
    );
    const session = fakeSession();
    const previousToken = session.accessToken;
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');
    const token = await refreshAccessTokenIfNeeded(session);
    expect(token).toBe(previousToken);
    expect(session.destroy).not.toHaveBeenCalled();
  });

  test('malformed token body (missing access_token) destroys session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => tokenResponse({ expires_in: 3600 } /* no access_token */))
    );
    const session = fakeSession();
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');
    const token = await refreshAccessTokenIfNeeded(session);
    expect(token).toBeNull();
    expect(session.destroy).toHaveBeenCalledTimes(1);
  });

  test('non-JSON body destroys session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('this is not json', { status: 200 }))
    );
    const session = fakeSession();
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');
    const token = await refreshAccessTokenIfNeeded(session);
    expect(token).toBeNull();
    expect(session.destroy).toHaveBeenCalledTimes(1);
  });

  test('fetch network error KEEPS session and returns previous token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNRESET');
      })
    );
    const session = fakeSession();
    const previousToken = session.accessToken;
    const { refreshAccessTokenIfNeeded } = await import('@/lib/auth/session');
    const token = await refreshAccessTokenIfNeeded(session);
    expect(token).toBe(previousToken);
    expect(session.destroy).not.toHaveBeenCalled();
  });
});
