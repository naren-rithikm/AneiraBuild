import { describe, expect, test } from 'vitest';
import {
  toFEProduct,
  type StorefrontProduct,
} from '@/lib/shopify/adapter';

function makeStorefrontProduct(
  overrides: Partial<StorefrontProduct> = {}
): StorefrontProduct {
  return {
    id: 'gid://shopify/Product/1',
    handle: 'slim-rope-chain',
    title: 'Slim Rope Chain',
    description: 'A 1.2mm rope chain in 18kt gold.',
    priceRange: {
      minVariantPrice: { amount: '42000.00', currencyCode: 'INR' },
    },
    images: {
      nodes: [
        { url: 'https://cdn.shopify.com/s/files/1/0001/products/a.jpg', altText: 'front' },
        { url: 'https://cdn.shopify.com/s/files/1/0001/products/b.jpg', altText: null },
      ],
    },
    collections: {
      nodes: [{ handle: 'everyday-gold', title: 'Everyday Gold' }],
    },
    variants: {
      nodes: [
        {
          id: 'gid://shopify/ProductVariant/1',
          title: 'Default Title',
          availableForSale: true,
          price: { amount: '42000.00', currencyCode: 'INR' },
        },
      ],
    },
    metafields: [],
    ...overrides,
  };
}

describe('toFEProduct — required fields', () => {
  test('maps handle, title, description from Shopify product', () => {
    const fe = toFEProduct(makeStorefrontProduct());
    expect(fe.id).toBe('slim-rope-chain');
    expect(fe.name).toBe('Slim Rope Chain');
    expect(fe.description).toBe('A 1.2mm rope chain in 18kt gold.');
  });

  test('bestseller is true only when tagged "bestseller" (case-insensitive)', () => {
    expect(toFEProduct(makeStorefrontProduct()).bestseller).toBe(false);
    expect(
      toFEProduct(makeStorefrontProduct({ tags: ['signature'] })).bestseller
    ).toBe(false);
    expect(
      toFEProduct(makeStorefrontProduct({ tags: ['Bestseller'] })).bestseller
    ).toBe(true);
    expect(
      toFEProduct(makeStorefrontProduct({ tags: ['new', 'bestseller'] })).bestseller
    ).toBe(true);
  });

  test('maps priceRange.minVariantPrice.amount (string) to price (number rupees)', () => {
    const fe = toFEProduct(makeStorefrontProduct());
    expect(fe.price).toBe(42000);
  });

  test('maps images.nodes[].url to images string array', () => {
    const fe = toFEProduct(makeStorefrontProduct());
    expect(fe.images).toEqual([
      'https://cdn.shopify.com/s/files/1/0001/products/a.jpg',
      'https://cdn.shopify.com/s/files/1/0001/products/b.jpg',
    ]);
  });
});

describe('toFEProduct — collectionKey resolution', () => {
  test('maps "everyday-gold" handle to collectionKey everyday-gold', () => {
    const fe = toFEProduct(makeStorefrontProduct());
    expect(fe.collectionKey).toBe('everyday-gold');
    expect(fe.collection).toBe('Everyday Gold');
  });

  test('maps "bridal-lightweight" Shopify handle to collectionKey bridal-gold', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        collections: { nodes: [{ handle: 'bridal-lightweight', title: 'Bridal Lightweight' }] },
      })
    );
    expect(fe.collectionKey).toBe('bridal-gold');
  });

  test('maps "lab-grown-diamonds" Shopify handle to collectionKey lab-diamond', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        collections: { nodes: [{ handle: 'lab-grown-diamonds', title: 'Lab-Grown Diamonds' }] },
      })
    );
    expect(fe.collectionKey).toBe('lab-diamond');
  });

  test('maps "92-5-silver" Shopify handle to collectionKey silver', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        collections: { nodes: [{ handle: '92-5-silver', title: '92.5 Silver' }] },
      })
    );
    expect(fe.collectionKey).toBe('silver');
  });

  test('falls back to everyday-gold when collection handle is unknown', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        collections: { nodes: [{ handle: 'whatever', title: 'Whatever' }] },
      })
    );
    expect(fe.collectionKey).toBe('everyday-gold');
    expect(fe.collection).toBe('Whatever');
  });

  test('falls back when no collections are present', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({ collections: { nodes: [] } })
    );
    expect(fe.collectionKey).toBe('everyday-gold');
    expect(fe.collection).toBe('Collection');
  });
});

describe('toFEProduct — variants & sizes', () => {
  test('omits sizes when there is a single default variant', () => {
    const fe = toFEProduct(makeStorefrontProduct());
    expect(fe.sizes).toBeUndefined();
  });

  test('includes sizes when there are multiple non-default variants', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        variants: {
          nodes: [
            {
              id: 'gid://shopify/ProductVariant/1',
              title: '16"',
              availableForSale: true,
              price: { amount: '42000', currencyCode: 'INR' },
            },
            {
              id: 'gid://shopify/ProductVariant/2',
              title: '18"',
              availableForSale: true,
              price: { amount: '44000', currencyCode: 'INR' },
            },
            {
              id: 'gid://shopify/ProductVariant/3',
              title: '20"',
              availableForSale: false,
              price: { amount: '46000', currencyCode: 'INR' },
            },
          ],
        },
      })
    );
    expect(fe.sizes).toEqual(['16"', '18"', '20"']);
  });
});

describe('toFEProduct — specs from metafields', () => {
  test('parses specs metafield (JSON-encoded array) into specs array', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        metafields: [
          {
            namespace: 'aneira',
            key: 'specs',
            value: JSON.stringify([
              { label: 'Metal', value: '18kt Gold' },
              { label: 'Hallmark', value: 'BIS 750' },
            ]),
            type: 'json',
          },
        ],
      })
    );
    expect(fe.specs).toEqual([
      { label: 'Metal', value: '18kt Gold' },
      { label: 'Hallmark', value: 'BIS 750' },
    ]);
  });

  test('returns empty specs when metafield is missing or invalid', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        metafields: [
          { namespace: 'aneira', key: 'specs', value: 'not-json{', type: 'json' },
        ],
      })
    );
    expect(fe.specs).toEqual([]);
  });

  test('returns empty specs when no metafields at all', () => {
    const fe = toFEProduct(makeStorefrontProduct({ metafields: [] }));
    expect(fe.specs).toEqual([]);
  });
});

describe('toFEProduct — options & selectedOptions', () => {
  test('maps product options and per-variant selectedOptions', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({
        options: [{ name: 'Size', values: ['7', '8'] }],
        variants: {
          nodes: [
            {
              id: 'gid://shopify/ProductVariant/1',
              title: 'Size 7',
              availableForSale: true,
              price: { amount: '42000.00', currencyCode: 'INR' },
              selectedOptions: [{ name: 'Size', value: '7' }],
            },
            {
              id: 'gid://shopify/ProductVariant/2',
              title: 'Size 8',
              availableForSale: true,
              price: { amount: '42000.00', currencyCode: 'INR' },
              selectedOptions: [{ name: 'Size', value: '8' }],
            },
          ],
        },
      })
    );
    expect(fe.options).toEqual([{ name: 'Size', values: ['7', '8'] }]);
    expect(fe.variants[0].selectedOptions).toEqual([
      { name: 'Size', value: '7' },
    ]);
    expect(fe.variants[1].selectedOptions).toEqual([
      { name: 'Size', value: '8' },
    ]);
  });

  test('emits empty options array when Shopify product has no options', () => {
    const fe = toFEProduct(makeStorefrontProduct());
    expect(fe.options).toEqual([]);
  });

  test('emits empty selectedOptions array when variant omits them (card fragment)', () => {
    const fe = toFEProduct(makeStorefrontProduct());
    expect(fe.variants[0].selectedOptions).toEqual([]);
  });
});

describe('toFEProduct — defensive defaults', () => {
  test('handles empty description', () => {
    const fe = toFEProduct(makeStorefrontProduct({ description: '' }));
    expect(fe.description).toBe('');
  });

  test('handles zero images', () => {
    const fe = toFEProduct(
      makeStorefrontProduct({ images: { nodes: [] } })
    );
    expect(fe.images).toEqual([]);
  });

  // Regression — list-path ProductCardFragment omits variants + metafields.
  // toFEProduct must accept those fields being undefined.
  test('handles undefined variants (list-path card fragment)', () => {
    const p = makeStorefrontProduct();
    delete (p as Partial<typeof p>).variants;
    const fe = toFEProduct(p);
    expect(fe.variants).toEqual([]);
    expect(fe.sizes).toBeUndefined();
    expect(fe.defaultVariantId).toBe('stub:slim-rope-chain');
  });

  test('handles undefined metafields (list-path card fragment)', () => {
    const p = makeStorefrontProduct();
    delete (p as Partial<typeof p>).metafields;
    const fe = toFEProduct(p);
    expect(fe.specs).toEqual([]);
  });

  test('handles both variants and metafields undefined together', () => {
    const p = makeStorefrontProduct();
    delete (p as Partial<typeof p>).variants;
    delete (p as Partial<typeof p>).metafields;
    expect(() => toFEProduct(p)).not.toThrow();
  });
});
