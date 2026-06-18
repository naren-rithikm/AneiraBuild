import { describe, expect, test } from 'vitest';
import {
  computePrice,
  isMetalType,
  METAL_TYPES,
  type MetalRates,
} from '@/lib/pricing/compute';

/**
 * The pricing formula is the single most failure-sensitive piece of
 * the dynamic-pricing feature: a wrong number here is a wrong charge
 * on the customer's card. Every branch + boundary is tested.
 *
 * Reference rates (representative INR values for 2026):
 *   gold_22k   = ₹7,200 / g
 *   gold_18k   = ₹5,900 / g
 *   gold_14k   = ₹4,600 / g
 *   silver_925 = ₹95  / g
 *   rose_gold  = ₹6,000 / g
 *   platinum   = ₹3,500 / g
 *   lab_diamond_per_carat = ₹25,000
 */
const RATES: MetalRates = {
  gold_22k: 7_200,
  gold_18k: 5_900,
  gold_14k: 4_600,
  silver_925: 95,
  rose_gold: 6_000,
  platinum: 3_500,
  lab_diamond_per_carat: 25_000,
};

describe('isMetalType', () => {
  test.each(METAL_TYPES)('accepts known metal "%s"', (m) => {
    expect(isMetalType(m)).toBe(true);
  });

  test('rejects unknown metal strings', () => {
    expect(isMetalType('gold_24k')).toBe(false);
    expect(isMetalType('brass')).toBe(false);
    expect(isMetalType('')).toBe(false);
  });

  test('rejects non-string values', () => {
    expect(isMetalType(null)).toBe(false);
    expect(isMetalType(undefined)).toBe(false);
    expect(isMetalType(0)).toBe(false);
    expect(isMetalType({})).toBe(false);
    expect(isMetalType([])).toBe(false);
  });
});

describe('computePrice — happy path (gold)', () => {
  test('gold 22k, 10g, no diamond, ₹15,000 making', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // metal = 72,000 ; diamond = 0 ; making = 15,000
    // gst   = 3% of 87,000 = 2,610
    // total = 89,610
    expect(r.breakdown.metalValue).toBe(72_000);
    expect(r.breakdown.diamondValue).toBe(0);
    expect(r.breakdown.makingCharges).toBe(15_000);
    expect(r.breakdown.gst).toBe(2_610);
    expect(r.breakdown.finalPriceInr).toBe(89_610);
  });

  test('gold 22k, 5.5g (fractional), no diamond, ₹8,000 making', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5.5,
        diamondCarats: 0,
        makingChargesInr: 8_000,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // metal = 39,600 ; making = 8,000 ; gst = 3% of 47,600 = 1,428
    // total = 49,028
    expect(r.breakdown.finalPriceInr).toBe(49_028);
  });

  test('gold 18k, 4.2g, with 0.5 ct diamond, ₹12,000 making', () => {
    const r = computePrice(
      {
        metalType: 'gold_18k',
        metalWeightGrams: 4.2,
        diamondCarats: 0.5,
        makingChargesInr: 12_000,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // metal   = 5900 * 4.2 = 24,780
    // diamond = 25,000 * 0.5 = 12,500
    // making  = 12,000
    // gst     = 3% of (24,780 + 12,000) = 3% of 36,780 = 1,103.4 → 1,103.40
    // total   = round(24,780 + 12,500 + 12,000 + 1,103.4) = 50,383
    expect(r.breakdown.metalValue).toBe(24_780);
    expect(r.breakdown.diamondValue).toBe(12_500);
    expect(r.breakdown.gst).toBeCloseTo(1_103.4, 2);
    expect(r.breakdown.finalPriceInr).toBe(50_383);
  });

  test('silver 925, 25g, no diamond, ₹500 making', () => {
    const r = computePrice(
      {
        metalType: 'silver_925',
        metalWeightGrams: 25,
        diamondCarats: 0,
        makingChargesInr: 500,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // metal = 2,375 ; making = 500 ; gst = 3% of 2,875 = 86.25
    // total = round(2,375 + 0 + 500 + 86.25) = 2,961
    expect(r.breakdown.finalPriceInr).toBe(2_961);
  });

  test('platinum, 6g, no diamond, no making (free)', () => {
    const r = computePrice(
      {
        metalType: 'platinum',
        metalWeightGrams: 6,
        diamondCarats: 0,
        makingChargesInr: 0,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // metal = 21,000 ; gst = 3% of 21,000 = 630 ; total = 21,630
    expect(r.breakdown.finalPriceInr).toBe(21_630);
  });
});

describe('computePrice — skip-and-keep semantics (safety net)', () => {
  test('null metal_type → skip (operator has not categorised product yet)', () => {
    const r = computePrice(
      {
        metalType: null,
        metalWeightGrams: 10,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('missing_metal_type');
  });

  test('invalid metal_type string → skip', () => {
    const r = computePrice(
      {
        metalType: 'tungsten',
        metalWeightGrams: 10,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('invalid_metal_type');
  });

  test('null weight → skip', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: null,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('missing_weight');
  });

  test('zero weight → skip (would compute ₹0 product)', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 0,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('missing_weight');
  });

  test('negative weight → skip', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: -3,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('missing_weight');
  });

  test('NaN weight → skip', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: NaN,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('missing_weight');
  });

  test('rate not yet set (zero gold rate) → skip', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      { ...RATES, gold_22k: 0 }
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('rate_not_set');
  });

  test('NaN rate → skip (would otherwise produce NaN price)', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: 0,
        makingChargesInr: 15_000,
      },
      { ...RATES, gold_22k: NaN }
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.skipReason).toBe('rate_not_set');
  });
});

describe('computePrice — diamond handling edge cases', () => {
  test('product with diamond but diamond rate unset → keep gold price, diamond_value=0 (does NOT skip)', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: 0.3,
        makingChargesInr: 15_000,
      },
      { ...RATES, lab_diamond_per_carat: 0 }
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Gold still prices; diamond contributes 0. Operator sees the
    // recompute report mark this product as "missing diamond rate"
    // and corrects it the next morning. Better than skipping the
    // gold product entirely.
    expect(r.breakdown.diamondValue).toBe(0);
    expect(r.breakdown.finalPriceInr).toBe(89_610);
  });

  test('null diamondCarats treated as 0 (most products have no stone)', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: null,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.breakdown.diamondValue).toBe(0);
  });

  test('negative diamondCarats coerced to 0 (defensive)', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: -0.5,
        makingChargesInr: 15_000,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.breakdown.diamondValue).toBe(0);
  });
});

describe('computePrice — making charges edge cases', () => {
  test('null making charges → 0', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: 0,
        makingChargesInr: null,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // metal = 72,000 ; gst = 3% of 72,000 = 2,160 ; total = 74,160
    expect(r.breakdown.makingCharges).toBe(0);
    expect(r.breakdown.finalPriceInr).toBe(74_160);
  });

  test('negative making charges coerced to 0', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        diamondCarats: 0,
        makingChargesInr: -500,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.breakdown.makingCharges).toBe(0);
  });
});

describe('computePrice — rounding contract', () => {
  test('result is integer rupees (nearest ₹1)', () => {
    const r = computePrice(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 7.37,
        diamondCarats: 0.123,
        makingChargesInr: 12_345,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Number.isInteger(r.breakdown.finalPriceInr)).toBe(true);
  });

  test('breakdown values round-half-up to 2 decimal places', () => {
    const r = computePrice(
      {
        metalType: 'silver_925',
        metalWeightGrams: 1,
        diamondCarats: 0,
        makingChargesInr: 100,
      },
      RATES
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // gst = 3% of 195 = 5.85 — must not become 5.8499999999...
    expect(r.breakdown.gst).toBe(5.85);
  });
});
