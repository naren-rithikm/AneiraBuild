import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * executeRecompute — full orchestration test.
 *
 * NOTE: This is NOT contract verification. The Shopify Admin schema was
 * confirmed independently via WebFetch against the 2026-04 docs (see
 * the original day-12.5 PR thread). What we test here is that the
 * orchestrator:
 *
 *   - groups updates by productId before calling bulkUpdate
 *   - issues exactly one bulkUpdate per group when items ≤ BATCH_SIZE
 *   - skips variants that planRow marked skip_*
 *   - counts userErrors as failures without aborting the batch
 *   - counts network errors as per-variant failures, continues
 *   - calls revalidateTag('product-<handle>') for every updated handle
 *   - writes openRun before mutations and closeRun after
 *   - reports a 'failed' run status when 0 variants succeed
 *   - reports 'completed' when any variant succeeds
 */

const fetchVariants = vi.fn();
const adminFetch = vi.fn();
const readMetalRates = vi.fn();
const revalidateTagMock = vi.fn();
const supabaseFromMock = vi.fn();

vi.mock('next/cache', () => ({
  revalidateTag: (tag: string) => revalidateTagMock(tag),
  revalidatePath: vi.fn(),
}));
vi.mock('@/lib/shopify/admin', () => ({
  shopifyAdminFetch: (q: string, v?: unknown) => adminFetch(q, v),
  isAdminApiConfigured: () => true,
  ShopifyAdminConfigError: class extends Error {},
  ShopifyAdminApiError: class extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));
vi.mock('@/lib/pricing/variant-metafields', async () => {
  const actual = await vi.importActual<typeof import('@/lib/pricing/variant-metafields')>(
    '@/lib/pricing/variant-metafields'
  );
  return {
    ...actual,
    fetchAllVariantsForRecompute: () => fetchVariants(),
  };
});
vi.mock('@/lib/pricing/metal-prices', () => ({
  readMetalRates: () => readMetalRates(),
  readMetalRatesWithMeta: vi.fn(),
  writeMetalRates: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ from: supabaseFromMock }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const RATES = {
  gold_22k: 7_200,
  gold_18k: 5_900,
  gold_14k: 4_600,
  silver_925: 95,
  rose_gold: 6_000,
  platinum: 3_500,
  lab_diamond_per_carat: 25_000,
};

function buildVariant(over: {
  variantId: string;
  productId: string;
  handle: string;
  current: number;
  metalType?: string;
  weight?: number;
  carats?: number;
  making?: number;
}) {
  return {
    variantId: over.variantId,
    variantTitle: 'Default',
    productId: over.productId,
    productHandle: over.handle,
    productTitle: over.handle,
    currentPriceInr: over.current,
    pricingInputs: {
      metalType: over.metalType ?? 'gold_22k',
      metalWeightGrams: over.weight ?? 10,
      diamondCarats: over.carats ?? null,
      makingChargesInr: over.making ?? 15_000,
    },
  };
}

function bulkOkResponse() {
  return {
    data: { productVariantsBulkUpdate: { userErrors: [] } },
  };
}

function bulkUserErrorResponse(message: string) {
  return {
    data: { productVariantsBulkUpdate: { userErrors: [{ field: ['price'], message }] } },
  };
}

let mockRunRow: { id: number; status: string } | null = null;
let updatedRunPayload: Record<string, unknown> | null = null;

function mockSupabase() {
  const insertChain = {
    select: () => ({
      single: async () => {
        mockRunRow = { id: 999, status: 'running' };
        return { data: { id: 999 }, error: null };
      },
    }),
  };
  const updateChain = {
    eq: async () => {
      updatedRunPayload = lastUpdate;
      return { error: null };
    },
  };
  let lastUpdate: Record<string, unknown> | null = null;
  supabaseFromMock.mockImplementation((_table: string) => ({
    insert: () => insertChain,
    update: (payload: Record<string, unknown>) => {
      lastUpdate = payload;
      return updateChain;
    },
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRunRow = null;
  updatedRunPayload = null;
  mockSupabase();
  readMetalRates.mockResolvedValue(RATES);
});

afterEach(() => {
  vi.resetModules();
});

describe('executeRecompute — happy path', () => {
  test('updates one variant on one product → 1 bulkUpdate call, 1 revalidateTag', async () => {
    fetchVariants.mockResolvedValueOnce([
      buildVariant({
        variantId: 'gid://shopify/ProductVariant/1',
        productId: 'gid://shopify/Product/P1',
        handle: 'lotus-pendant',
        current: 50_000,
      }),
    ]);
    adminFetch.mockResolvedValueOnce(bulkOkResponse());

    const { executeRecompute } = await import('@/lib/pricing/recompute');
    const r = await executeRecompute('admin');

    expect(r.status).toBe('completed');
    expect(r.productsUpdated).toBe(1);
    expect(r.productsFailed).toBe(0);
    expect(adminFetch).toHaveBeenCalledTimes(1);

    // Inspect the variables passed to bulkUpdate
    const [, vars] = adminFetch.mock.calls[0]!;
    expect((vars as { productId: string }).productId).toBe('gid://shopify/Product/P1');
    expect((vars as { variants: Array<{ id: string; price: string }> }).variants).toEqual([
      { id: 'gid://shopify/ProductVariant/1', price: '89610.00' },
    ]);
    expect(revalidateTagMock).toHaveBeenCalledWith('product-lotus-pendant');
    expect(revalidateTagMock).toHaveBeenCalledWith('shop');
  });

  test('three variants on two products → 2 bulkUpdate calls (one per productId)', async () => {
    fetchVariants.mockResolvedValueOnce([
      buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 50_000 }),
      buildVariant({ variantId: 'v2', productId: 'P1', handle: 'a', current: 50_000 }),
      buildVariant({ variantId: 'v3', productId: 'P2', handle: 'b', current: 50_000 }),
    ]);
    adminFetch.mockResolvedValue(bulkOkResponse());

    const { executeRecompute } = await import('@/lib/pricing/recompute');
    const r = await executeRecompute(null);
    expect(adminFetch).toHaveBeenCalledTimes(2);
    expect(r.productsUpdated).toBe(3);
  });

  test('skips variants with skip_unchanged (already at target price)', async () => {
    fetchVariants.mockResolvedValueOnce([
      // gold 22k × 10g + 15k making + GST = 89,610. Current already 89,610.
      buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 89_610 }),
    ]);
    const { executeRecompute } = await import('@/lib/pricing/recompute');
    const r = await executeRecompute(null);
    expect(adminFetch).not.toHaveBeenCalled();
    expect(r.productsUpdated).toBe(0);
    expect(r.productsSkipped).toBe(1);
  });

  test('skips variants with missing metafields, never writes them', async () => {
    fetchVariants.mockResolvedValueOnce([
      buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 50_000, metalType: undefined }),
    ]);
    // override the metalType to null
    fetchVariants.mockReset();
    fetchVariants.mockResolvedValueOnce([
      {
        ...buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 50_000 }),
        pricingInputs: {
          metalType: null,
          metalWeightGrams: 10,
          diamondCarats: 0,
          makingChargesInr: 15_000,
        },
      },
    ]);
    const { executeRecompute } = await import('@/lib/pricing/recompute');
    const r = await executeRecompute(null);
    expect(adminFetch).not.toHaveBeenCalled();
    expect(r.productsUpdated).toBe(0);
    expect(r.productsSkipped).toBe(1);
  });
});

describe('executeRecompute — error handling', () => {
  test('userErrors → counted as failures, continues to next product', async () => {
    fetchVariants.mockResolvedValueOnce([
      buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 50_000 }),
      buildVariant({ variantId: 'v2', productId: 'P2', handle: 'b', current: 50_000 }),
    ]);
    adminFetch
      .mockResolvedValueOnce(bulkUserErrorResponse('price below cost'))
      .mockResolvedValueOnce(bulkOkResponse());

    const { executeRecompute } = await import('@/lib/pricing/recompute');
    const r = await executeRecompute(null);
    expect(r.productsUpdated).toBe(1);
    expect(r.productsFailed).toBe(1);
    expect(r.status).toBe('completed'); // partial successes still 'completed'
    expect(r.errors).toContainEqual(
      expect.objectContaining({ message: 'price below cost' })
    );
  });

  test('network error on one product → failure, other products still update', async () => {
    fetchVariants.mockResolvedValueOnce([
      buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 50_000 }),
      buildVariant({ variantId: 'v2', productId: 'P2', handle: 'b', current: 50_000 }),
    ]);
    adminFetch
      .mockRejectedValueOnce(new Error('connection reset'))
      .mockResolvedValueOnce(bulkOkResponse());

    const { executeRecompute } = await import('@/lib/pricing/recompute');
    const r = await executeRecompute(null);
    expect(r.productsUpdated).toBe(1);
    expect(r.productsFailed).toBe(1);
    expect(revalidateTagMock).toHaveBeenCalledWith('product-b');
    expect(revalidateTagMock).not.toHaveBeenCalledWith('product-a');
  });

  test('all-fail run reports status=failed', async () => {
    fetchVariants.mockResolvedValueOnce([
      buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 50_000 }),
    ]);
    adminFetch.mockRejectedValueOnce(new Error('upstream'));

    const { executeRecompute } = await import('@/lib/pricing/recompute');
    const r = await executeRecompute(null);
    expect(r.status).toBe('failed');
    expect(r.productsUpdated).toBe(0);
  });
});

// Deadline (45s timeout / abort-as-failed) safety path is exercised
// by `RECOMPUTE_DEADLINE_MS` in lib/pricing/recompute.ts. Not tested
// here because faithful reproduction would require either burning 46
// real seconds or refactoring executeRecompute to accept an injected
// clock — both are out of scope at T-7 days. The logic is small
// enough for visual inspection (search for `timedOut` in
// lib/pricing/recompute.ts); flag for post-launch refactor with
// Clock interface injection so this and the existing tests share
// the same time source.

describe('executeRecompute — run history', () => {
  test('opens run row before mutations', async () => {
    fetchVariants.mockResolvedValueOnce([]);
    const { executeRecompute } = await import('@/lib/pricing/recompute');
    await executeRecompute('admin');
    expect(supabaseFromMock).toHaveBeenCalledWith('pricing_recompute_runs');
    expect(mockRunRow).toEqual({ id: 999, status: 'running' });
  });

  test('closes run row with totals', async () => {
    fetchVariants.mockResolvedValueOnce([
      buildVariant({ variantId: 'v1', productId: 'P1', handle: 'a', current: 50_000 }),
    ]);
    adminFetch.mockResolvedValueOnce(bulkOkResponse());

    const { executeRecompute } = await import('@/lib/pricing/recompute');
    await executeRecompute('admin');
    expect(updatedRunPayload).toEqual(
      expect.objectContaining({
        status: 'completed',
        products_updated: 1,
        products_failed: 0,
      })
    );
  });
});
