import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * Admin API client — retry policy on transient failures.
 *
 *   - 429 → retry once after Retry-After (capped at 10s)
 *   - 502/503/504 → retry once
 *   - 5xx other (500) → no retry (likely query bug)
 *   - second 429 → throw (no infinite loops)
 *   - missing Retry-After header → 2s default
 */

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  process.env = { ...ORIGINAL_ENV };
  process.env.SHOPIFY_ADMIN_API_TOKEN = 'shpat_test';
  process.env.SHOPIFY_STORE_DOMAIN = 'aneira-2.myshopify.com';
});

afterEach(() => {
  vi.useRealTimers();
  process.env = ORIGINAL_ENV;
  vi.restoreAllMocks();
});

function okResponse(): Response {
  return new Response(JSON.stringify({ data: { ok: true } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function throttleResponse(retryAfter: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (retryAfter !== null) headers['retry-after'] = retryAfter;
  return new Response('Too Many Requests', { status: 429, headers });
}

describe('shopifyAdminFetch — 429 retry', () => {
  test('retries once after honoring Retry-After (seconds)', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(throttleResponse('3'))
      .mockResolvedValueOnce(okResponse());

    const { shopifyAdminFetch } = await import('@/lib/shopify/admin');
    const promise = shopifyAdminFetch('query { __typename }');
    // Allow the first fetch to resolve and the retry wait scheduling.
    await vi.advanceTimersByTimeAsync(3_000);
    const r = await promise;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((r.data as { ok: boolean }).ok).toBe(true);
  });

  test('falls back to 2s default when Retry-After header is missing', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(throttleResponse(null))
      .mockResolvedValueOnce(okResponse());

    const { shopifyAdminFetch } = await import('@/lib/shopify/admin');
    const promise = shopifyAdminFetch('query { __typename }');
    await vi.advanceTimersByTimeAsync(2_000);
    await promise;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('caps Retry-After at 10s even when Shopify says 60', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(throttleResponse('60'))
      .mockResolvedValueOnce(okResponse());

    const { shopifyAdminFetch } = await import('@/lib/shopify/admin');
    const promise = shopifyAdminFetch('query { __typename }');
    await vi.advanceTimersByTimeAsync(10_000);
    await promise;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('throws on the second 429 — no infinite loops', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(throttleResponse('1'))
      .mockResolvedValueOnce(throttleResponse('1'));

    const { shopifyAdminFetch, ShopifyAdminApiError } = await import('@/lib/shopify/admin');
    // Capture the rejection on a swallow handler so vitest doesn't see
    // it as an unhandled-rejection event when fake timers advance.
    const promise = shopifyAdminFetch('query { __typename }');
    const caught = promise.catch((e) => e);
    await vi.advanceTimersByTimeAsync(1_500);
    const err = await caught;
    expect(err).toBeInstanceOf(ShopifyAdminApiError);
  });

  test('5xx (502) retries once', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('bad gateway', { status: 502 })
      )
      .mockResolvedValueOnce(okResponse());

    const { shopifyAdminFetch } = await import('@/lib/shopify/admin');
    const promise = shopifyAdminFetch('query { __typename }');
    await vi.advanceTimersByTimeAsync(2_000);
    await promise;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('500 (deterministic error) does NOT retry', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('internal error', { status: 500 })
      );

    const { shopifyAdminFetch, ShopifyAdminApiError } = await import('@/lib/shopify/admin');
    await expect(shopifyAdminFetch('query { bad }')).rejects.toBeInstanceOf(
      ShopifyAdminApiError
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
