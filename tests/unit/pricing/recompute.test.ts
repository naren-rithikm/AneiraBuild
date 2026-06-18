import { describe, expect, test } from 'vitest';
import { planRow } from '@/lib/pricing/recompute';
import type { MetalRates } from '@/lib/pricing/compute';
import {
  rawToVariantForRecompute,
} from '@/lib/pricing/variant-metafields';

const RATES: MetalRates = {
  gold_22k: 7_200,
  gold_18k: 5_900,
  gold_14k: 4_600,
  silver_925: 95,
  rose_gold: 6_000,
  platinum: 3_500,
  lab_diamond_per_carat: 25_000,
};

function variant(overrides: Partial<{
  variantId: string;
  productId: string;
  productHandle: string;
  productTitle: string;
  variantTitle: string;
  currentPriceInr: number;
  metalType: string | null;
  metalWeightGrams: number | null;
  diamondCarats: number | null;
  makingChargesInr: number | null;
}> = {}) {
  // Use the `in` operator so explicit `null` overrides reach the
  // formula — `??` would replace null with the default.
  return {
    variantId: overrides.variantId ?? 'gid://shopify/ProductVariant/1',
    productId: overrides.productId ?? 'gid://shopify/Product/1',
    productHandle: overrides.productHandle ?? 'lotus-pendant',
    productTitle: overrides.productTitle ?? 'Lotus Pendant',
    variantTitle: overrides.variantTitle ?? 'Default Title',
    currentPriceInr: overrides.currentPriceInr ?? 80_000,
    pricingInputs: {
      metalType: 'metalType' in overrides ? (overrides.metalType ?? null) : 'gold_22k',
      metalWeightGrams: 'metalWeightGrams' in overrides ? (overrides.metalWeightGrams ?? null) : 10,
      diamondCarats: 'diamondCarats' in overrides ? (overrides.diamondCarats ?? null) : null,
      makingChargesInr: 'makingChargesInr' in overrides ? (overrides.makingChargesInr ?? null) : 15_000,
    },
  };
}

describe('planRow — decision routing', () => {
  test('marks variant for UPDATE when new price differs by > ₹1', () => {
    // gold 22k × 10g + ₹15k making + 3% GST = ₹89,610. Current is ₹80,000.
    const r = planRow(variant({ currentPriceInr: 80_000 }), RATES);
    expect(r.decision).toBe('update');
    expect(r.newPriceInr).toBe(89_610);
    expect(r.delta).toBe(9_610);
  });

  test('SKIPS as unchanged when new price within ±₹1 of current', () => {
    const r = planRow(variant({ currentPriceInr: 89_610 }), RATES);
    expect(r.decision).toBe('skip_unchanged');
    expect(r.newPriceInr).toBe(89_610);
    expect(r.delta).toBe(0);
  });

  test('SKIPS as unchanged at ±₹1 boundary (₹1 off)', () => {
    const r = planRow(variant({ currentPriceInr: 89_611 }), RATES);
    expect(r.decision).toBe('skip_unchanged');
  });

  test('UPDATES at ±₹2 boundary (just outside threshold)', () => {
    const r = planRow(variant({ currentPriceInr: 89_612 }), RATES);
    expect(r.decision).toBe('update');
    expect(r.delta).toBe(-2);
  });

  test('SKIPS as missing when metafield metal_type absent', () => {
    const r = planRow(variant({ metalType: null }), RATES);
    expect(r.decision).toBe('skip_missing');
    expect(r.skipReason).toBe('missing_metal_type');
    expect(r.newPriceInr).toBeNull();
  });

  test('SKIPS as missing on typo in metal_type', () => {
    const r = planRow(variant({ metalType: 'gold24' }), RATES);
    expect(r.decision).toBe('skip_missing');
    expect(r.skipReason).toBe('invalid_metal_type');
  });

  test('SKIPS as missing when weight absent or zero', () => {
    const a = planRow(variant({ metalWeightGrams: null }), RATES);
    expect(a.decision).toBe('skip_missing');
    expect(a.skipReason).toBe('missing_weight');

    const b = planRow(variant({ metalWeightGrams: 0 }), RATES);
    expect(b.decision).toBe('skip_missing');
  });

  test('SKIPS as rate_not_set when gold rate is 0 (admin has not entered yet)', () => {
    const r = planRow(variant({}), { ...RATES, gold_22k: 0 });
    expect(r.decision).toBe('skip_rate');
    expect(r.skipReason).toBe('rate_not_set');
  });

  test('carries productId through unchanged (used for grouping)', () => {
    const r = planRow(
      variant({ productId: 'gid://shopify/Product/777' }),
      RATES
    );
    expect(r.productId).toBe('gid://shopify/Product/777');
  });
});

describe('rawToVariantForRecompute — metafield parsing', () => {
  function raw(over: {
    metalType?: string | null;
    weight?: string | null;
    carats?: string | null;
    making?: string | null;
    price?: string;
  } = {}) {
    const mf = (key: string, value: string | null) =>
      value === null ? null : { namespace: 'aneira', key, value };
    const pick = <K extends keyof typeof over>(k: K, def: string): string | null =>
      k in over ? (over[k] ?? null) : def;
    return {
      id: 'gid://shopify/ProductVariant/42',
      title: 'Default',
      price: over.price ?? '50000.00',
      product: {
        id: 'gid://shopify/Product/9',
        handle: 'piece-9',
        title: 'Piece 9',
      },
      metalType: mf('metal_type', pick('metalType', 'gold_22k')),
      weight: mf('metal_weight_grams', pick('weight', '10')),
      carats: mf('diamond_carats', pick('carats', '0')),
      making: mf('making_charges_inr', pick('making', '15000')),
    };
  }

  test('happy path: gold 22k, 10g, no diamond, ₹15k making', () => {
    const v = rawToVariantForRecompute(raw());
    expect(v.pricingInputs.metalType).toBe('gold_22k');
    expect(v.pricingInputs.metalWeightGrams).toBe(10);
    expect(v.pricingInputs.diamondCarats).toBe(0);
    expect(v.pricingInputs.makingChargesInr).toBe(15_000);
    expect(v.currentPriceInr).toBe(50_000);
  });

  test('fractional values parse correctly', () => {
    const v = rawToVariantForRecompute(
      raw({ weight: '4.275', carats: '0.30', making: '12500' })
    );
    expect(v.pricingInputs.metalWeightGrams).toBe(4.275);
    expect(v.pricingInputs.diamondCarats).toBe(0.3);
  });

  test('absent metafield → null on that field', () => {
    const v = rawToVariantForRecompute(raw({ metalType: null }));
    expect(v.pricingInputs.metalType).toBeNull();
  });

  test('empty-string metal_type → null (treated as unset)', () => {
    const v = rawToVariantForRecompute(raw({ metalType: '' }));
    expect(v.pricingInputs.metalType).toBeNull();
  });

  test('whitespace stripped from metal_type', () => {
    const v = rawToVariantForRecompute(raw({ metalType: '  gold_22k  ' }));
    expect(v.pricingInputs.metalType).toBe('gold_22k');
  });

  test('non-numeric metafield value → null (not NaN)', () => {
    const v = rawToVariantForRecompute(raw({ weight: 'twelve' }));
    expect(v.pricingInputs.metalWeightGrams).toBeNull();
  });

  test('Shopify price string with decimals → rounded integer rupees', () => {
    const v = rawToVariantForRecompute(raw({ price: '50000.49' }));
    expect(v.currentPriceInr).toBe(50_000);
    const w = rawToVariantForRecompute(raw({ price: '50000.50' }));
    expect(w.currentPriceInr).toBe(50_001);
  });

  test('preserves Shopify GIDs as-is', () => {
    const v = rawToVariantForRecompute(raw());
    expect(v.variantId).toBe('gid://shopify/ProductVariant/42');
    expect(v.productId).toBe('gid://shopify/Product/9');
  });
});
