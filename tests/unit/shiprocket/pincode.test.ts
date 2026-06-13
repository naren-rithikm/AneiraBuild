/**
 * Unit tests for the Shiprocket pincode serviceability layer.
 *
 * Covers:
 *   1. Invalid (non-Indian) pincode → `serviceable: false`
 *   2. Pincode starting with 0 rejected at the Zod boundary
 *   3. Missing creds → stub-mode response (3-day ETA, source: 'stub')
 *   4. Stub-mode COD rule: pincode starting with 6 (south India) has COD
 *   5. Cache hit when Redis returns a prior result (source: 'cache')
 *   6. Cache miss + Shiprocket success → result is cached for 1 hour
 *   7. Shiprocket 401 → client retries once, then bubbles up; pincode wrapper
 *      catches and returns stub (no infinite loop)
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// --- Hoisted mock state so vi.mock factories can read them. ---
const envState = vi.hoisted(() => ({
  SHIPROCKET_EMAIL: undefined as string | undefined,
  SHIPROCKET_PASSWORD: undefined as string | undefined,
  SHIPROCKET_TOKEN_TTL_MS: 86_400_000,
}));
const redisState = vi.hoisted(() => ({
  client: null as null | {
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown, opts?: { ex?: number }) => Promise<'OK'>;
  },
}));

vi.mock('@/lib/env', () => ({
  get env() {
    return envState;
  },
}));

vi.mock('@/lib/upstash', () => ({
  getRedis: () => redisState.client,
}));

// server-only is a guard for non-server bundles; in vitest we no-op it.
vi.mock('server-only', () => ({}));

beforeEach(() => {
  envState.SHIPROCKET_EMAIL = undefined;
  envState.SHIPROCKET_PASSWORD = undefined;
  envState.SHIPROCKET_TOKEN_TTL_MS = 86_400_000;
  redisState.client = null;
  vi.resetModules();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pincodeSchema — Zod boundary', () => {
  test('rejects pincode starting with 0', async () => {
    const { pincodeSchema } = await import('@/lib/shiprocket/pincode');
    expect(pincodeSchema.safeParse('012345').success).toBe(false);
  });

  test('rejects short pincode', async () => {
    const { pincodeSchema } = await import('@/lib/shiprocket/pincode');
    expect(pincodeSchema.safeParse('60008').success).toBe(false);
  });

  test('accepts valid 6-digit pincode', async () => {
    const { pincodeSchema } = await import('@/lib/shiprocket/pincode');
    const r = pincodeSchema.safeParse('600088');
    expect(r.success).toBe(true);
  });
});

describe('checkServiceability — invalid input', () => {
  test('invalid (non-pincode) input → serviceable: false', async () => {
    const { checkServiceability } = await import('@/lib/shiprocket/pincode');
    const r = await checkServiceability('not-a-pincode');
    expect(r.serviceable).toBe(false);
    expect(r.etaDays).toBeNull();
    expect(r.codAvailable).toBe(false);
  });
});

describe('checkServiceability — stub mode (no creds)', () => {
  test('missing creds → stub-mode response with 3-day ETA', async () => {
    // No creds set in envState.
    const { checkServiceability } = await import('@/lib/shiprocket/pincode');
    const r = await checkServiceability('411001'); // Pune
    expect(r.serviceable).toBe(true);
    expect(r.etaDays).toBe(3);
    expect(r.source).toBe('stub');
  });

  test('stub mode: pincode starting with 6 has COD (south India)', async () => {
    const { checkServiceability } = await import('@/lib/shiprocket/pincode');
    const south = await checkServiceability('600088'); // Chennai
    const north = await checkServiceability('110001'); // Delhi
    expect(south.codAvailable).toBe(true);
    expect(north.codAvailable).toBe(false);
  });

  test('stub mode + order ≥ ₹50k → freeShippingEligible: true', async () => {
    const { checkServiceability } = await import('@/lib/shiprocket/pincode');
    const r = await checkServiceability('600088', { orderValueInr: 75_000 });
    expect(r.freeShippingEligible).toBe(true);
  });
});

describe('checkServiceability — Redis cache', () => {
  test('cache hit returns stored result with source: "cache"', async () => {
    const stored = {
      serviceable: true,
      pincode: '600088',
      etaDays: 2,
      codAvailable: true,
      freeShippingEligible: false,
      source: 'shiprocket' as const,
    };
    redisState.client = {
      get: vi.fn().mockResolvedValue(stored),
      set: vi.fn().mockResolvedValue('OK'),
    };

    const { checkServiceability } = await import('@/lib/shiprocket/pincode');
    const r = await checkServiceability('600088', { orderValueInr: 60_000 });
    expect(r.source).toBe('cache');
    expect(r.etaDays).toBe(2);
    // freeShippingEligible is RECOMPUTED from current order value, not cached.
    expect(r.freeShippingEligible).toBe(true);
    expect(redisState.client.get).toHaveBeenCalledWith('pincode:600088');
  });

  test('cache miss + Shiprocket success → result is cached', async () => {
    const setSpy = vi.fn().mockResolvedValue('OK');
    redisState.client = {
      get: vi.fn().mockResolvedValue(null),
      set: setSpy,
    };
    envState.SHIPROCKET_EMAIL = 'ops@aneira.in';
    envState.SHIPROCKET_PASSWORD = 'fake-password';

    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as URL | Request).toString();
      if (url.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: 'tok-abc' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/courier/serviceability/')) {
        return new Response(
          JSON.stringify({
            data: {
              available_courier_companies: [
                {
                  courier_company_id: 1,
                  courier_name: 'Delhivery',
                  estimated_delivery_days: '2',
                  cod: 1,
                },
                {
                  courier_company_id: 2,
                  courier_name: 'BlueDart',
                  estimated_delivery_days: '4',
                  cod: 0,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const { checkServiceability } = await import('@/lib/shiprocket/pincode');
    const r = await checkServiceability('600088');
    expect(r.serviceable).toBe(true);
    expect(r.source).toBe('shiprocket');
    expect(r.etaDays).toBe(2); // best-case across couriers
    expect(r.codAvailable).toBe(true);
    expect(setSpy).toHaveBeenCalledWith(
      'pincode:600088',
      expect.objectContaining({ serviceable: true, etaDays: 2 }),
      { ex: 3600 },
    );
    expect(fetchSpy).toHaveBeenCalled();
  });
});

describe('checkServiceability — 401 retry safety', () => {
  test('Shiprocket 401 retries once then throws; wrapper returns stub (no infinite loop)', async () => {
    envState.SHIPROCKET_EMAIL = 'ops@aneira.in';
    envState.SHIPROCKET_PASSWORD = 'fake-password';
    redisState.client = null; // no cache, force network path

    let authCount = 0;
    let svcCount = 0;
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as URL | Request).toString();
      if (url.includes('/auth/login')) {
        authCount++;
        return new Response(JSON.stringify({ token: `tok-${authCount}` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/courier/serviceability/')) {
        svcCount++;
        // Always 401 — simulates server-side token rejection.
        return new Response('Unauthorized', { status: 401 });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const { checkServiceability } = await import('@/lib/shiprocket/pincode');
    const r = await checkServiceability('600088');

    // Wrapper caught the error → fell back to stub.
    expect(r.source).toBe('stub');
    expect(r.serviceable).toBe(true);
    // Exactly one retry: 2 auth calls + 2 serviceability calls (not an infinite loop).
    expect(authCount).toBe(2);
    expect(svcCount).toBe(2);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });
});
