import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const FAKE_OPENID = {
  issuer: 'https://aneira.myshopify.com',
  authorization_endpoint: 'https://aneira.myshopify.com/authentication/oauth/authorize',
  token_endpoint: 'https://shopify.com/00000000/auth/oauth/token',
  jwks_uri: 'https://shopify.com/00000000/.well-known/jwks',
  end_session_endpoint: 'https://aneira.myshopify.com/authentication/oauth/logout',
};

describe('customer-discovery', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-31T00:00:00Z'));
    fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify(FAKE_OPENID), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchSpy);
    const mod = await import('@/lib/shopify/customer-discovery');
    mod.__resetOpenIdConfigCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('discovery URL targets the STOREFRONT domain (not shopify.com/authentication)', async () => {
    const { getOpenIdConfig } = await import('@/lib/shopify/customer-discovery');
    await getOpenIdConfig();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const calledUrl = fetchSpy.mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain('aneira.myshopify.com/.well-known/openid-configuration');
    expect(calledUrl).not.toContain('shopify.com/authentication');
  });

  test('caches across calls inside the TTL window', async () => {
    const { getOpenIdConfig } = await import('@/lib/shopify/customer-discovery');
    await getOpenIdConfig();
    await getOpenIdConfig();
    await getOpenIdConfig();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('refetches after the 1h TTL expires', async () => {
    const { getOpenIdConfig } = await import('@/lib/shopify/customer-discovery');
    await getOpenIdConfig();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    await getOpenIdConfig();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('throws on non-OK discovery response', async () => {
    fetchSpy.mockResolvedValueOnce(new Response('not found', { status: 404 }));
    const { getOpenIdConfig, __resetOpenIdConfigCache } = await import(
      '@/lib/shopify/customer-discovery'
    );
    __resetOpenIdConfigCache();
    await expect(getOpenIdConfig()).rejects.toThrow(/OpenID discovery failed: 404/);
  });
});
