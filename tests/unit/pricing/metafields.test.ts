import { describe, expect, test } from 'vitest';
import { extractPricingInputs } from '@/lib/pricing/metafields';

function mf(key: string, value: string) {
  return { namespace: 'aneira', key, value };
}

describe('extractPricingInputs', () => {
  test('extracts all 8 fields when present', () => {
    const out = extractPricingInputs([
      mf('metal_type', 'gold_22k'),
      mf('metal_weight_grams', '5.062'),
      mf('making_type', 'percent'),
      mf('making_value', '21.2'),
      mf('making_discount_pct', '20'),
      mf('stone_rate_carat', '150.43'),
      mf('stone_carat', '9.8'),
      mf('stone_count', '1'),
    ]);
    expect(out).toEqual({
      metalType: 'gold_22k',
      metalWeightGrams: 5.062,
      makingType: 'percent',
      makingValue: 21.2,
      makingDiscountPct: 20,
      stoneRatePerUnit: 150.43,
      stoneWeight: 9.8,
      stoneCount: 1,
    });
  });

  test('null when a required field is absent', () => {
    const out = extractPricingInputs([
      mf('making_type', 'percent'),
      mf('making_value', '12'),
    ]);
    expect(out.metalType).toBeNull();
    expect(out.metalWeightGrams).toBeNull();
  });

  test('accepts metafields from `custom` namespace (Shopify default)', () => {
    const out = extractPricingInputs([
      { namespace: 'custom', key: 'metal_type', value: 'gold_22k' },
      mf('metal_weight_grams', '5'),
    ]);
    expect(out.metalType).toBe('gold_22k');
    expect(out.metalWeightGrams).toBe(5);
  });

  test('ignores metafields from unrelated namespaces', () => {
    const out = extractPricingInputs([
      { namespace: 'global', key: 'metal_type', value: 'gold_22k' },
      mf('metal_weight_grams', '5'),
    ]);
    expect(out.metalType).toBeNull();
    expect(out.metalWeightGrams).toBe(5);
  });

  test('aneira namespace wins when both aneira + custom carry the same key', () => {
    const out = extractPricingInputs([
      { namespace: 'custom', key: 'metal_type', value: 'gold_18k' },
      mf('metal_type', 'gold_22k'), // aneira ns
    ]);
    expect(out.metalType).toBe('gold_22k');
  });

  test('treats empty-string values as null', () => {
    const out = extractPricingInputs([
      mf('metal_type', ''),
      mf('metal_weight_grams', ''),
    ]);
    expect(out.metalType).toBeNull();
    expect(out.metalWeightGrams).toBeNull();
  });

  test('handles null entries in the array (Shopify returns null for missing identifier in identifiers query)', () => {
    const out = extractPricingInputs([
      null,
      mf('metal_type', 'gold_22k'),
      null,
      mf('metal_weight_grams', '5'),
    ]);
    expect(out.metalType).toBe('gold_22k');
    expect(out.metalWeightGrams).toBe(5);
  });

  test('non-numeric decimal value → null', () => {
    const out = extractPricingInputs([
      mf('metal_weight_grams', 'five grams'),
    ]);
    expect(out.metalWeightGrams).toBeNull();
  });

  test('trims metal_type whitespace', () => {
    const out = extractPricingInputs([mf('metal_type', '  gold_22k  ')]);
    expect(out.metalType).toBe('gold_22k');
  });

  test('stone fields independently optional', () => {
    const out = extractPricingInputs([
      mf('metal_type', 'gold_22k'),
      mf('metal_weight_grams', '5'),
      mf('making_type', 'percent'),
      mf('making_value', '12'),
    ]);
    expect(out.stoneRatePerUnit).toBeNull();
    expect(out.stoneWeight).toBeNull();
    expect(out.stoneCount).toBeNull();
    expect(out.makingDiscountPct).toBeNull();
  });
});
