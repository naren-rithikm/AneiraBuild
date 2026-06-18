import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * Admin API client — config gate + error mapping. Pins:
 *
 *   - isAdminApiConfigured() = true only when token AND a real shop
 *     domain (not the stub) are set. Stops dry-run/preview from trying
 *     to call against `stub.myshopify.com` in a keyless deploy.
 *   - shopifyAdminFetch throws ShopifyAdminConfigError when token unset.
 *   - shopifyAdminFetch throws ShopifyAdminApiError on non-2xx.
 *   - shopifyAdminFetch throws ShopifyAdminApiError when GraphQL
 *     returns top-level `errors`.
 */

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  process.env = { ...ORIGINAL_ENV };
});

afterEach(() => {
  process.env = ORIGINAL_ENV;
  vi.restoreAllMocks();
});

describe('isAdminApiConfigured', () => {
  test('returns false when SHOPIFY_ADMIN_API_TOKEN unset', async () => {
    delete process.env.SHOPIFY_ADMIN_API_TOKEN;
    process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
    const { isAdminApiConfigured } = await import('@/lib/shopify/admin');
    expect(isAdminApiConfigured()).toBe(false);
  });

  test('returns false when store domain is the dev stub', async () => {
    process.env.SHOPIFY_ADMIN_API_TOKEN = 'shpat_test';
    process.env.SHOPIFY_STORE_DOMAIN = 'stub.myshopify.com';
    const { isAdminApiConfigured } = await import('@/lib/shopify/admin');
    expect(isAdminApiConfigured()).toBe(false);
  });

  test('returns true when token + real domain both set', async () => {
    process.env.SHOPIFY_ADMIN_API_TOKEN = 'shpat_test_token';
    process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
    const { isAdminApiConfigured } = await import('@/lib/shopify/admin');
    expect(isAdminApiConfigured()).toBe(true);
  });
});

describe('shopifyAdminFetch — error paths', () => {
  test('throws ShopifyAdminConfigError when token missing', async () => {
    delete process.env.SHOPIFY_ADMIN_API_TOKEN;
    process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
    const { shopifyAdminFetch, ShopifyAdminConfigError } = await import(
      '@/lib/shopify/admin'
    );
    await expect(shopifyAdminFetch('query { shop { name } }')).rejects.toBeInstanceOf(
      ShopifyAdminConfigError
    );
  });

  test('throws ShopifyAdminApiError on 4xx', async () => {
    process.env.SHOPIFY_ADMIN_API_TOKEN = 'shpat_test_token';
    process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' })
      );
    const { shopifyAdminFetch, ShopifyAdminApiError } = await import(
      '@/lib/shopify/admin'
    );
    await expect(shopifyAdminFetch('query { shop { name } }')).rejects.toBeInstanceOf(
      ShopifyAdminApiError
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('throws ShopifyAdminApiError on top-level GraphQL errors', async () => {
    process.env.SHOPIFY_ADMIN_API_TOKEN = 'shpat_test_token';
    process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          errors: [{ message: 'Field "shopzz" does not exist' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    const { shopifyAdminFetch, ShopifyAdminApiError } = await import(
      '@/lib/shopify/admin'
    );
    await expect(
      shopifyAdminFetch('query { shopzz { name } }')
    ).rejects.toBeInstanceOf(ShopifyAdminApiError);
  });

  test('returns parsed data on 200 with no errors', async () => {
    process.env.SHOPIFY_ADMIN_API_TOKEN = 'shpat_test_token';
    process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: { shop: { name: 'Aneira' } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    const { shopifyAdminFetch } = await import('@/lib/shopify/admin');
    const r = await shopifyAdminFetch<{ shop: { name: string } }>(
      'query { shop { name } }'
    );
    expect(r.data?.shop.name).toBe('Aneira');
  });

  test('sends X-Shopify-Access-Token header', async () => {
    process.env.SHOPIFY_ADMIN_API_TOKEN = 'shpat_my_token_123';
    process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    const { shopifyAdminFetch } = await import('@/lib/shopify/admin');
    await shopifyAdminFetch('query { __typename }');
    const call = fetchMock.mock.calls[0]!;
    const init = call[1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Shopify-Access-Token']).toBe('shpat_my_token_123');
  });
});
