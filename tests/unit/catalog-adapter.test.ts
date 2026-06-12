import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// Mock the Shopify catalog layer so we can drive failure paths.
vi.mock('@/lib/shopify/catalog', () => ({
  fetchProducts: vi.fn(),
  fetchProductByHandle: vi.fn(),
  fetchCollectionByHandle: vi.fn(),
  fetchProductsByIds: vi.fn(),
  fetchShop: vi.fn(),
  predictiveSearch: vi.fn(),
  CACHE: { product: 60, collection: 60 },
}));

beforeEach(() => {
  (process.env as { NODE_ENV?: string }).NODE_ENV = 'development';
  process.env.SHOPIFY_STOREFRONT_API_TOKEN = 'shpat_real_looking_token';
  vi.resetModules();
  vi.resetAllMocks();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('loadAllProducts — Shopify-only, no mock seed', () => {
  test('returns empty (NOT seed) when Shopify throws', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProducts).mockRejectedValueOnce(new Error('upstream'));
    const { loadAllProducts } = await import('@/lib/catalog-adapter');
    const result = await loadAllProducts();
    expect(result).toEqual([]);
  });

  test('returns empty when Shopify returns []', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProducts).mockResolvedValueOnce([]);
    const { loadAllProducts } = await import('@/lib/catalog-adapter');
    const result = await loadAllProducts();
    expect(result).toEqual([]);
  });
});

describe('loadProductByHandle — Shopify-only', () => {
  test('returns undefined when Shopify throws', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProductByHandle).mockRejectedValueOnce(new Error('boom'));
    const { loadProductByHandle } = await import('@/lib/catalog-adapter');
    const result = await loadProductByHandle('slim-rope-chain');
    expect(result).toBeUndefined();
  });

  test('returns undefined when Shopify returns null', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProductByHandle).mockResolvedValueOnce(null);
    const { loadProductByHandle } = await import('@/lib/catalog-adapter');
    const result = await loadProductByHandle('nope-not-a-real-handle');
    expect(result).toBeUndefined();
  });
});

describe('loadProductsByCollection', () => {
  test('"all" delegates to loadAllProducts (does not call Shopify collection API)', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProducts).mockResolvedValueOnce([]);
    vi.mocked(catalog.fetchCollectionByHandle).mockResolvedValueOnce(null);
    const { loadProductsByCollection } = await import('@/lib/catalog-adapter');
    await loadProductsByCollection('all');
    expect(catalog.fetchCollectionByHandle).not.toHaveBeenCalled();
    expect(catalog.fetchProducts).toHaveBeenCalledTimes(1);
  });

  test('returns empty (NOT seed) on Shopify failure', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchCollectionByHandle).mockRejectedValueOnce(new Error('upstream'));
    const { loadProductsByCollection } = await import('@/lib/catalog-adapter');
    const result = await loadProductsByCollection('silver');
    expect(result).toEqual([]);
  });

  // Internal storefront keys must be translated to this store's real Shopify
  // collection handles before querying.
  test.each([
    ['everyday-gold', 'everyday-gold'],
    ['bridal-gold', 'bridal-lightweight'],
    ['lab-diamond', 'lab-grown-diamonds'],
    ['silver', '92-5-silver'],
  ])('maps internal key %s → Shopify handle %s', async (key, expectedHandle) => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchCollectionByHandle).mockResolvedValueOnce(null);
    const { loadProductsByCollection } = await import('@/lib/catalog-adapter');
    await loadProductsByCollection(key);
    expect(catalog.fetchCollectionByHandle).toHaveBeenCalledWith(
      expectedHandle,
      expect.objectContaining({ first: 100 })
    );
  });
});

describe('loadRelatedFor — excludes self, Shopify-only', () => {
  test('returns empty when the product is not found', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProductByHandle).mockResolvedValueOnce(null);
    const { loadRelatedFor } = await import('@/lib/catalog-adapter');
    const result = await loadRelatedFor('slim-rope-chain');
    expect(result).toEqual([]);
  });
});
