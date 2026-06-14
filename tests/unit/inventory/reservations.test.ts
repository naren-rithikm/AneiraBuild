import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  getSupabase: vi.fn(),
}));
vi.mock('@/lib/upstash', () => ({
  getRedis: vi.fn(),
}));
// Alias `env` to live process.env so per-test mutations flow into env.*
// reads from production code. Mirror the pattern used by other unit tests.
vi.mock('@/lib/env', () => ({ env: process.env }));

import {
  acquireReservation,
  confirmReservationsForOrder,
  releaseReservationsForOrder,
  expireOldReservations,
  extractVariantIdsFromOrder,
} from '@/lib/inventory/reservations';
import { getSupabase } from '@/lib/supabase';
import { getRedis } from '@/lib/upstash';

const CART_A = 'gid://shopify/Cart/cart-a';
const CART_B = 'gid://shopify/Cart/cart-b';
const VARIANT = 'gid://shopify/ProductVariant/42';
const ORDER_ID = '9876543210';

// ---------------------------------------------------------------------------
// Mock builders for the Supabase fluent client.
// ---------------------------------------------------------------------------

interface QueryResult<T> {
  data: T | null;
  error: { code?: string; message: string } | null;
}

interface MockTable<T> {
  // SELECT chain
  selectResult?: QueryResult<T>;
  // INSERT chain
  insertResult?: QueryResult<T>;
  // UPDATE chain
  updateResult?: QueryResult<T[]>;
  // Captured calls for assertions.
  inserts: unknown[];
  updates: unknown[];
  updateFilters: Array<Record<string, unknown>>;
}

function makeSupabase<T extends { id: number }>(table: MockTable<T>) {
  const updateChain = (payload: unknown) => {
    table.updates.push(payload);
    const filter: Record<string, unknown> = {};
    table.updateFilters.push(filter);
    const chain: any = {
      eq: (col: string, val: unknown) => {
        filter[col] = val;
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        filter[col] = vals;
        return chain;
      },
      lt: (col: string, val: unknown) => {
        filter[`${col}__lt`] = val;
        return chain;
      },
      select: () => Promise.resolve(table.updateResult ?? { data: [], error: null }),
      then: (resolve: (v: QueryResult<T[]>) => unknown) =>
        Promise.resolve(table.updateResult ?? { data: [], error: null }).then(resolve),
    };
    return chain;
  };

  const selectChain = () => {
    const chain: any = {
      eq: () => chain,
      in: () => chain,
      maybeSingle: () =>
        Promise.resolve(table.selectResult ?? { data: null, error: null }),
    };
    return chain;
  };

  const insertChain = (payload: unknown) => {
    table.inserts.push(payload);
    return {
      select: () => ({
        single: () =>
          Promise.resolve(table.insertResult ?? { data: null, error: null }),
      }),
    };
  };

  return {
    from: () => ({
      select: selectChain,
      insert: insertChain,
      update: updateChain,
    }),
  };
}

function newTable<T extends { id: number }>(): MockTable<T> {
  return { inserts: [], updates: [], updateFilters: [] };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('acquireReservation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    vi.mocked(getRedis).mockReturnValue(null);
  });

  test('returns db_unconfigured when SUPABASE_URL missing', async () => {
    delete process.env.SUPABASE_URL;
    const res = await acquireReservation(CART_A, VARIANT, 1);
    expect(res).toEqual({ ok: false, reason: 'db_unconfigured' });
  });

  test('returns unavailable when quantity <= 0', async () => {
    const res = await acquireReservation(CART_A, VARIANT, 0);
    expect(res).toEqual({ ok: false, reason: 'unavailable' });
  });

  test('returns lock_failed when in-memory lock is held by an in-flight acquire', async () => {
    // Use a unique variant so global in-memory lock state doesn't leak.
    const variant = `${VARIANT}/lock-contended-${Math.random()}`;
    const table = newTable<{ id: number }>();
    table.insertResult = { data: { id: 1 }, error: null };

    // Stall the first call inside its Supabase select so it holds the
    // in-memory lock while we issue the second call.
    let releaseFirst!: () => void;
    const blocker = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const supabaseStalled = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              in: () => ({
                maybeSingle: () => blocker.then(() => ({ data: null, error: null })),
              }),
            }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: () => Promise.resolve({ data: { id: 1 }, error: null }),
          }),
        }),
        update: () => {
          const chain: any = {
            eq: () => chain,
            in: () => chain,
            lt: () => chain,
            select: () => Promise.resolve({ data: null, error: null }),
            then: (r: any) => Promise.resolve({ data: null, error: null }).then(r),
          };
          return chain;
        },
      }),
    };
    vi.mocked(getSupabase).mockReturnValue(supabaseStalled as never);

    const first = acquireReservation(CART_A, variant, 1);
    // Yield to let `first` grab the in-memory lock.
    await Promise.resolve();
    await Promise.resolve();
    const second = await acquireReservation(CART_B, variant, 1);
    expect(second).toEqual({ ok: false, reason: 'lock_failed' });
    releaseFirst();
    await first;
  });

  test('happy path: inserts held row, returns id with existing=false', async () => {
    const table = newTable<{ id: number }>();
    table.selectResult = { data: null, error: null };
    table.insertResult = { data: { id: 7 }, error: null };
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    const res = await acquireReservation(CART_A, `${VARIANT}/happy`, 1);
    expect(res).toEqual({ ok: true, reservationId: 7, existing: false });
    expect(table.inserts).toHaveLength(1);
    expect(table.inserts[0]).toMatchObject({
      cart_id: CART_A,
      variant_id: `${VARIANT}/happy`,
      quantity: 1,
      status: 'held',
    });
  });

  test('idempotent: existing held row for same cart+variant returns existing=true and refreshes expiry', async () => {
    const table = newTable<{ id: number }>();
    table.selectResult = { data: { id: 99 }, error: null };
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    const res = await acquireReservation(CART_A, `${VARIANT}/idem`, 1);
    expect(res).toEqual({ ok: true, reservationId: 99, existing: true });
    expect(table.inserts).toHaveLength(0);
    // 2 updates: (1) inline expiry sweep (released), (2) idempotent refresh (expires_at).
    expect(table.updates).toHaveLength(2);
    // First update is the sweep (status -> released).
    expect(table.updates[0]).toHaveProperty('status', 'released');
    // Second update is the refresh (extends expires_at).
    expect(table.updates[1]).toHaveProperty('expires_at');
  });

  test('cross-cart same-variant: unique constraint (23505) -> unavailable', async () => {
    // The whole point of Stage H: buyer B cannot hold a variant buyer A
    // already holds. The partial unique index on variant_id (where active)
    // triggers 23505 on B's insert.
    const table = newTable<{ id: number }>();
    table.selectResult = { data: null, error: null };
    table.insertResult = {
      data: null,
      error: { code: '23505', message: 'unique violation' },
    };
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    const res = await acquireReservation(CART_B, `${VARIANT}/contended`, 1);
    expect(res).toEqual({ ok: false, reason: 'unavailable' });
  });

  test('uses Redis lock when available; failed acquire returns lock_failed', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://upstash.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    const redis = {
      set: vi.fn().mockResolvedValue(null), // NX returns null when key exists
      get: vi.fn(),
      del: vi.fn(),
    };
    vi.mocked(getRedis).mockReturnValue(redis as never);

    const res = await acquireReservation(CART_A, `${VARIANT}/redis`, 1);
    expect(res).toEqual({ ok: false, reason: 'lock_failed' });
    expect(redis.set).toHaveBeenCalledWith(
      `inventory:lock:${VARIANT}/redis`,
      expect.any(String),
      { nx: true, ex: 10 },
    );
  });

  test('Redis lock acquired then released on success', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://upstash.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    let storedToken: string | null = null;
    const redis = {
      set: vi.fn().mockImplementation((_k: string, v: string) => {
        storedToken = v;
        return Promise.resolve('OK');
      }),
      get: vi.fn().mockImplementation(() => Promise.resolve(storedToken)),
      del: vi.fn().mockResolvedValue(1),
    };
    vi.mocked(getRedis).mockReturnValue(redis as never);

    const table = newTable<{ id: number }>();
    table.selectResult = { data: null, error: null };
    table.insertResult = { data: { id: 11 }, error: null };
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    const res = await acquireReservation(CART_A, `${VARIANT}/redis-ok`, 1);
    expect(res).toEqual({ ok: true, reservationId: 11, existing: false });
    expect(redis.del).toHaveBeenCalled();
  });
});

describe('confirmReservationsForOrder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
  });

  test('updates held rows for the given variant_ids with confirmed + shopify_order_id', async () => {
    const table = newTable<{ id: number }>();
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    await confirmReservationsForOrder([VARIANT], ORDER_ID);

    expect(table.updates).toHaveLength(1);
    expect(table.updates[0]).toMatchObject({
      status: 'confirmed',
      shopify_order_id: ORDER_ID,
    });
    expect(table.updateFilters[0]).toMatchObject({
      status: 'held',
      variant_id: [VARIANT],
    });
  });

  test('no-op when variantIds is empty (does not mass-confirm)', async () => {
    const table = newTable<{ id: number }>();
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    await confirmReservationsForOrder([], ORDER_ID);
    expect(table.updates).toHaveLength(0);
  });

  test('no-op when Supabase unconfigured', async () => {
    delete process.env.SUPABASE_URL;
    const table = newTable<{ id: number }>();
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    await confirmReservationsForOrder([VARIANT], ORDER_ID);
    expect(getSupabase).not.toHaveBeenCalled();
  });
});

describe('releaseReservationsForOrder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
  });

  test('updates rows matched by shopify_order_id to released', async () => {
    const table = newTable<{ id: number }>();
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    await releaseReservationsForOrder(ORDER_ID);
    expect(table.updates).toHaveLength(1);
    expect(table.updates[0]).toMatchObject({ status: 'released' });
    expect(table.updateFilters[0]).toMatchObject({
      shopify_order_id: ORDER_ID,
      status: ['held', 'confirmed'],
    });
  });
});

describe('expireOldReservations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
  });

  test('returns count of rows released', async () => {
    const table = newTable<{ id: number }>();
    table.updateResult = { data: [{ id: 1 }, { id: 2 }], error: null };
    vi.mocked(getSupabase).mockReturnValue(makeSupabase(table) as never);

    const count = await expireOldReservations();
    expect(count).toBe(2);
    expect(table.updateFilters[0]).toMatchObject({ status: 'held' });
    expect(table.updateFilters[0]).toHaveProperty('expires_at__lt');
  });

  test('returns 0 when Supabase unconfigured', async () => {
    delete process.env.SUPABASE_URL;
    const count = await expireOldReservations();
    expect(count).toBe(0);
  });
});

describe('extractVariantIdsFromOrder', () => {
  test('coerces numeric variant_id to Storefront GID', () => {
    const ids = extractVariantIdsFromOrder({
      line_items: [
        { variant_id: 12345 },
        { variant_id: '67890' },
        { variant_id: 'gid://shopify/ProductVariant/111' },
      ],
    });
    expect(ids).toEqual([
      'gid://shopify/ProductVariant/12345',
      'gid://shopify/ProductVariant/67890',
      'gid://shopify/ProductVariant/111',
    ]);
  });

  test('returns [] when line_items absent or malformed', () => {
    expect(extractVariantIdsFromOrder({})).toEqual([]);
    expect(extractVariantIdsFromOrder({ line_items: 'nope' })).toEqual([]);
    expect(extractVariantIdsFromOrder({ line_items: [{}] })).toEqual([]);
  });
});
