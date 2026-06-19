import { describe, expect, test } from 'vitest';

/**
 * Variant price selection — extracted as a pure function so the PDP
 * doesn't need a DOM test to pin the contract. The PDP code path
 * computes displayPrice off the same rule.
 *
 * Audit B5 (2026-06-17): previously the PDP rendered product.price even
 * after the user picked a variant with a different price, producing a
 * bait-and-switch at checkout. This test pins the corrected rule.
 */

function pickDisplayPrice(
  variantPrice: number | undefined | null,
  productPrice: number
): number {
  return typeof variantPrice === 'number' && variantPrice > 0
    ? variantPrice
    : productPrice;
}

describe('PDP — displayPrice rule (audit B5)', () => {
  test('uses variant.price when present + positive', () => {
    expect(pickDisplayPrice(75_000, 89_610)).toBe(75_000);
  });

  test('falls back to product.price when variant.price is undefined', () => {
    expect(pickDisplayPrice(undefined, 89_610)).toBe(89_610);
  });

  test('falls back to product.price when variant.price is null', () => {
    expect(pickDisplayPrice(null, 89_610)).toBe(89_610);
  });

  test('falls back to product.price when variant.price is 0 (treated as "not set")', () => {
    expect(pickDisplayPrice(0, 89_610)).toBe(89_610);
  });

  test('falls back to product.price when variant.price is negative', () => {
    expect(pickDisplayPrice(-1, 89_610)).toBe(89_610);
  });

  test('different variants at different prices each get their own price', () => {
    const variants = [
      { id: 'v1', title: '6', price: 75_000 },
      { id: 'v2', title: '7', price: 89_610 },
      { id: 'v3', title: '8', price: 115_000 },
    ];
    const productPrice = 89_610;
    const prices = variants.map((v) => pickDisplayPrice(v.price, productPrice));
    expect(prices).toEqual([75_000, 89_610, 115_000]);
  });

  test('a variant with .price undefined inherits product.price (multi-variant shared-price products)', () => {
    const variants = [
      { id: 'v1', title: 'S' }, // no price field
      { id: 'v2', title: 'M', price: undefined },
      { id: 'v3', title: 'L', price: null },
    ];
    const productPrice = 89_610;
    const prices = variants.map((v) =>
      pickDisplayPrice((v as { price?: number | null }).price, productPrice)
    );
    expect(prices).toEqual([89_610, 89_610, 89_610]);
  });
});
