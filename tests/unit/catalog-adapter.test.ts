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

// Default env to stub-token so fallback gating fires.
beforeEach(() => {
  (process.env as { NODE_ENV?: string }).NODE_ENV = 'development';
  process.env.SHOPIFY_STOREFRONT_API_TOKEN = 'stub_token_for_tests';
  vi.resetModules();
  vi.resetAllMocks();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('loadAllProducts — fallback paths', () => {
  test('returns static seed when Shopify throws', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProducts).mockRejectedValueOnce(new Error('upstream'));
    const { loadAllProducts } = await import('@/lib/catalog-adapter');
    const { PRODUCTS } = await import('@/lib/products');
    const result = await loadAllProducts();
    expect(result.length).toBe(PRODUCTS.length);
    expect(result[0].id).toBe(PRODUCTS[0].id);
  });

  test('returns static seed when Shopify returns []', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProducts).mockResolvedValueOnce([]);
    const { loadAllProducts } = await import('@/lib/catalog-adapter');
    const { PRODUCTS } = await import('@/lib/products');
    const result = await loadAllProducts();
    expect(result.length).toBe(PRODUCTS.length);
  });
});

describe('loadProductByHandle', () => {
  test('returns static seed when Shopify throws and handle is in seed', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProductByHandle).mockRejectedValueOnce(new Error('boom'));
    const { loadProductByHandle } = await import('@/lib/catalog-adapter');
    const result = await loadProductByHandle('slim-rope-chain');
    expect(result?.id).toBe('slim-rope-chain');
  });

  test('returns undefined when Shopify returns null and handle is not in seed', async () => {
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

  test('falls back to static seed filtered by collectionKey on Shopify failure', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchCollectionByHandle).mockRejectedValueOnce(new Error('upstream'));
    const { loadProductsByCollection } = await import('@/lib/catalog-adapter');
    const result = await loadProductsByCollection('silver');
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((p) => p.collectionKey === 'silver')).toBe(true);
  });
});

describe('loadRelatedFor — excludes self', () => {
  test('returns static seed products excluding the queried handle', async () => {
    const catalog = await import('@/lib/shopify/catalog');
    // First call resolves the product itself; second resolves the collection.
    vi.mocked(catalog.fetchProductByHandle).mockResolvedValueOnce(null);
    vi.mocked(catalog.fetchCollectionByHandle).mockRejectedValueOnce(
      new Error('no collection')
    );
    const { loadRelatedFor } = await import('@/lib/catalog-adapter');
    const result = await loadRelatedFor('slim-rope-chain');
    expect(result.every((p) => p.id !== 'slim-rope-chain')).toBe(true);
  });
});

describe('shouldUseStaticFallback', () => {
  test('returns true in development', async () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'development';
    process.env.SHOPIFY_STOREFRONT_API_TOKEN = 'real-token-not-stub';
    vi.resetModules();
    const { shouldUseStaticFallback } = await import('@/lib/catalog-adapter');
    expect(shouldUseStaticFallback()).toBe(true);
  });

  test('returns true in production when token is a stub', async () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'production';
    process.env.SHOPIFY_STOREFRONT_API_TOKEN = 'stub_token_for_tests';
    vi.resetModules();
    const { shouldUseStaticFallback } = await import('@/lib/catalog-adapter');
    expect(shouldUseStaticFallback()).toBe(true);
  });

  test('returns false in production with a real token', async () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'production';
    process.env.SHOPIFY_STOREFRONT_API_TOKEN = 'shpat_real_looking_token';
    vi.resetModules();
    const { shouldUseStaticFallback } = await import('@/lib/catalog-adapter');
    expect(shouldUseStaticFallback()).toBe(false);
  });
});

describe('loadProductByHandle — production propagates errors', () => {
  test('rethrows Shopify errors when token is real and env is production', async () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'production';
    process.env.SHOPIFY_STOREFRONT_API_TOKEN = 'shpat_real_looking_token';
    vi.resetModules();
    const catalog = await import('@/lib/shopify/catalog');
    vi.mocked(catalog.fetchProductByHandle).mockRejectedValueOnce(new Error('shopify down'));
    const { loadProductByHandle } = await import('@/lib/catalog-adapter');
    await expect(loadProductByHandle('slim-rope-chain')).rejects.toThrow(/shopify down/);
  });
});
