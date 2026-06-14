/**
 * Unit tests for the pure shop filter/sort layer (`lib/shop/filter.ts`).
 *
 * The filter logic was extracted from the ShopView client component so it
 * could be exercised without rendering React. Each case asserts a single
 * dimension of behaviour.
 */

import { describe, expect, test } from 'vitest';
import { filterProducts } from '@/lib/shop/filter';
import type { FEProduct, FEVariant } from '@/lib/catalog-types';

function makeProduct(
  handle: string,
  price: number,
  hasStock: boolean
): FEProduct {
  const variant: FEVariant = {
    id: `stub:${handle}:v1`,
    title: 'Default',
    available: hasStock
  };
  return {
    id: handle,
    name: `Piece ${handle}`,
    collection: 'Everyday Gold',
    collectionKey: 'everyday-gold',
    price,
    images: [],
    description: '',
    specs: [],
    variants: [variant],
    defaultVariantId: variant.id
  };
}

const PRODUCTS: FEProduct[] = [
  makeProduct('a', 15_000, true),
  makeProduct('b', 32_000, true),
  makeProduct('c', 60_000, false),
  makeProduct('d', 80_000, true)
];

describe('filterProducts', () => {
  test('minPrice excludes items below the floor', () => {
    const out = filterProducts(PRODUCTS, { minPrice: 30_000 });
    expect(out.map((p) => p.id)).toEqual(['b', 'c', 'd']);
  });

  test('maxPrice excludes items above the ceiling', () => {
    const out = filterProducts(PRODUCTS, { maxPrice: 50_000 });
    expect(out.map((p) => p.id)).toEqual(['a', 'b']);
  });

  test('combined minPrice + maxPrice yields the band', () => {
    const out = filterProducts(PRODUCTS, {
      minPrice: 25_000,
      maxPrice: 50_000
    });
    expect(out.map((p) => p.id)).toEqual(['b']);
  });

  test('inStockOnly drops products whose every variant is unavailable', () => {
    const out = filterProducts(PRODUCTS, { inStockOnly: true });
    expect(out.map((p) => p.id)).toEqual(['a', 'b', 'd']);
  });

  test('sort price-asc orders cheapest first without mutating input', () => {
    const before = PRODUCTS.map((p) => p.id);
    const out = filterProducts(PRODUCTS, { sort: 'price-asc' });
    expect(out.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(PRODUCTS.map((p) => p.id)).toEqual(before);
  });

  test('sort price-desc orders most expensive first', () => {
    const out = filterProducts(PRODUCTS, { sort: 'price-desc' });
    expect(out.map((p) => p.id)).toEqual(['d', 'c', 'b', 'a']);
  });

  test('featured sort preserves source order', () => {
    const out = filterProducts(PRODUCTS, { sort: 'featured' });
    expect(out.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('zero minPrice/maxPrice are treated as no constraint', () => {
    const out = filterProducts(PRODUCTS, { minPrice: 0, maxPrice: 0 });
    expect(out).toHaveLength(PRODUCTS.length);
  });
});
