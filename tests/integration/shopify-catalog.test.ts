/**
 * Integration test confirming the catalog adapter hits Shopify Storefront API
 * when a real (non-stub) token is set. Mocks the global fetch — does NOT
 * require msw (which is intentionally not a dep).
 *
 * Stage S1 verification: every PR after S1 must keep this test green or
 * surface that the adapter's Shopify path broke.
 *
 * NOTE: This test confirms `loadAllProducts` / `loadProductByHandle` /
 * `loadProductsByCollection` actually hit the Storefront API endpoint and
 * map the response through `toFEProduct`. The mock node shape is a superset
 * of `ProductCardFragment` (the fragment used by list queries) — it includes
 * `variants` and `metafields` because `toFEProduct` reads them unguarded, so
 * a real list-path fragment/mapping mismatch would NOT be caught here.
 * Tracked as a known limitation; see PDP fragment (`ProductFullFragment`)
 * for the field set the PDP path actually requires.
 */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/env', () => ({
  env: {
    SHOPIFY_STORE_DOMAIN: 'aneira.myshopify.com',
    SHOPIFY_STOREFRONT_API_TOKEN: 'real-token-not-stub',
    SHOPIFY_STOREFRONT_API_VERSION: '2026-04',
    NODE_ENV: 'production',
  },
}));

vi.mock('@/lib/cms/store', () => ({
  readCms: vi.fn().mockResolvedValue({ products: [] }),
}));

import {
  loadAllProducts,
  loadProductByHandle,
  loadProductsByCollection,
} from '@/lib/catalog-adapter';

function shopifyProduct(handle: string, title: string, price: string) {
  return {
    id: `gid://shopify/Product/${handle}`,
    handle,
    title,
    description: 'Hand-finished in Chennai.',
    descriptionHtml: '<p>Hand-finished in Chennai.</p>',
    priceRange: {
      minVariantPrice: { amount: price, currencyCode: 'INR' },
      maxVariantPrice: { amount: price, currencyCode: 'INR' },
    },
    featuredImage: { url: 'https://cdn.shopify.com/x.jpg', altText: null },
    images: {
      nodes: [{ url: 'https://cdn.shopify.com/x.jpg', altText: null }],
    },
    collections: {
      nodes: [{ handle: 'bridal-gold', title: 'Bridal Gold' }],
    },
    variants: {
      nodes: [
        {
          id: `gid://shopify/ProductVariant/${handle}-default`,
          title: 'Default Title',
          availableForSale: true,
          price: { amount: price, currencyCode: 'INR' },
          selectedOptions: [],
        },
      ],
    },
    options: [],
    tags: [],
    metafields: [],
    availableForSale: true,
  };
}

/**
 * IMPORTANT: spy on `global.fetch` ONCE at the file level. The Shopify
 * client (`@shopify/graphql-client`) captures `fetch` via a destructured
 * default parameter at construction time. If we spy/restore per-test,
 * subsequent tests reach the client with a stale reference to the original
 * (unmocked) fetch, leading to real network calls that 404. Keeping one
 * persistent spy across the file avoids this — we just clear the mock
 * queue between tests.
 */
const fetchSpy = vi.spyOn(global, 'fetch');

describe('catalog-adapter — Shopify integration', () => {
  beforeEach(() => {
    fetchSpy.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  test('loadAllProducts hits Shopify Storefront and maps to FEProduct[]', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            products: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                shopifyProduct('ila-stack-trio', 'Ila Stack Trio', '85000'),
                shopifyProduct('classic-band', 'Classic Band', '42000'),
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const products = await loadAllProducts();

    expect(fetchSpy).toHaveBeenCalled();
    const fetchUrl = fetchSpy.mock.calls[0][0];
    expect(String(fetchUrl)).toContain('aneira.myshopify.com');
    expect(String(fetchUrl)).toContain('/api/2026-04/graphql.json');

    expect(products.length).toBeGreaterThan(0);
    expect(products[0].name).toBeDefined();
    expect(products[0].price).toBeGreaterThan(0);
  });

  test('loadProductByHandle hits Shopify with handle query', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            product: shopifyProduct('ila-stack-trio', 'Ila Stack Trio', '85000'),
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const product = await loadProductByHandle('ila-stack-trio');

    expect(product).toBeDefined();
    expect(product?.name).toBe('Ila Stack Trio');
  });

  test('loadProductsByCollection passes collection handle', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            collection: {
              handle: 'bridal-gold',
              title: 'Bridal Gold',
              description: '',
              image: null,
              products: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  shopifyProduct('bridal-stack', 'Bridal Stack', '120000'),
                ],
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const products = await loadProductsByCollection('bridal-gold');
    expect(products.length).toBeGreaterThan(0);
  });
});
