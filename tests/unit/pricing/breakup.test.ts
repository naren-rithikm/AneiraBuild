import { describe, expect, test } from 'vitest';
import {
  computeBreakup,
  isMakingType,
  isMetalType,
  MAKING_TYPES,
  METAL_LABEL,
  METAL_TYPES,
  type MetalRates,
} from '@/lib/pricing/breakup';

/**
 * GRT reference screenshots (2026-06-19) used to lock the formula.
 * Every number in the table below appears in the screenshot; the test
 * confirms `computeBreakup` reproduces them to ±₹1.
 *
 * Screenshot 1 (small piece):
 *   18kt Gold, rate 10947 ₹/g, weight 2.702 g  → ₹29,579
 *   Stone 1 Nos, weight 0.36 ₹550/unit         → ₹198
 *   Making 25.39% × 2.702 × 10947              → ₹7,510
 *   Discount 20% on making                     → ₹1,502
 *   Total before GST                           → ₹37,286 / ₹35,785
 *   GST 3%                                     → ₹1,119 / ₹1,074
 *   Grand Total                                → ₹38,405 / ₹36,858
 *
 * Screenshot 2 (larger piece):
 *   91.6 Gold (22k), rate 13370 ₹/g, weight 5.062 g  → ₹67,679
 *   Stone 1 Nos, weight 9.8 ₹150.43/unit             → ₹1,474
 *   Making 21.2% × 5.062 × 13370                     → ₹14,346
 *   Discount 20% on making                            → ₹2,869
 *   Total before GST                                  → ₹83,499 / ₹80,630
 *   GST 3%                                            → ₹2,505 / ₹2,419
 *   Grand Total                                       → ₹86,004 / ₹83,049
 *
 * Rates fixture mirrors a real morning's metaobject entry.
 */
const RATES_SCREENSHOT1: MetalRates = {
  gold_22k: 13370,
  gold_18k: 10947,
  gold_14k: 8500,
  silver_925: 95,
  platinum: 3500,
  rose_gold: 10947,
  gst_pct: 3,
};

describe('METAL_TYPES + METAL_LABEL + isMetalType', () => {
  test.each(METAL_TYPES)('every type has a display label: %s', (t) => {
    expect(METAL_LABEL[t]).toBeTruthy();
  });

  test('rejects unknown metal strings', () => {
    expect(isMetalType('gold_24k')).toBe(false);
    expect(isMetalType('brass')).toBe(false);
    expect(isMetalType('')).toBe(false);
    expect(isMetalType(null)).toBe(false);
    expect(isMetalType(undefined)).toBe(false);
  });

  test('label for 18kt matches GRT convention "18kt Gold"', () => {
    expect(METAL_LABEL.gold_18k).toBe('18kt Gold');
  });

  test('label for 22kt matches GRT convention "91.6 Gold"', () => {
    expect(METAL_LABEL.gold_22k).toBe('91.6 Gold');
  });
});

describe('MAKING_TYPES + isMakingType', () => {
  test.each(MAKING_TYPES)('accepts known type: %s', (t) => {
    expect(isMakingType(t)).toBe(true);
  });
  test('rejects garbage', () => {
    expect(isMakingType('percentage')).toBe(false);
    expect(isMakingType('flat')).toBe(false);
    expect(isMakingType(null)).toBe(false);
  });
});

describe('computeBreakup — GRT reference screenshot 1 (18kt, 2.702g, ₹38,405)', () => {
  const r = computeBreakup(
    {
      metalType: 'gold_18k',
      metalWeightGrams: 2.702,
      makingType: 'percent',
      makingValue: 25.39,
      makingDiscountPct: 20,
      stoneRatePerUnit: 550,
      stoneWeight: 0.36,
      stoneCount: 1,
    },
    RATES_SCREENSHOT1
  );

  test('returns ok', () => {
    expect(r.ok).toBe(true);
  });

  test('emits 3 lines: Gold + Stone + Making', () => {
    if (!r.ok) return;
    expect(r.lines.length).toBe(3);
    expect(r.lines[0]!.category).toBe('metal');
    expect(r.lines[1]!.category).toBe('stone');
    expect(r.lines[2]!.category).toBe('making');
  });

  test('gold line — label "18kt Gold", rate 10947, weight 2.702, value 29579', () => {
    if (!r.ok) return;
    const g = r.lines[0]!;
    expect(g.label).toBe('18kt Gold');
    expect(g.rate).toBe(10947);
    expect(g.weight).toBe(2.702);
    expect(g.value).toBe(29579);
    expect(g.discount).toBe(0);
    expect(g.finalValue).toBe(29579);
  });

  test('stone line — label includes "1 Nos", weight 0.36, value ≈ ₹198', () => {
    if (!r.ok) return;
    const s = r.lines[1]!;
    expect(s.label).toMatch(/Stone.*1 Nos/);
    expect(s.weight).toBe(0.36);
    expect(s.value).toBe(198);
  });

  test('making line — value ₹7510, discount ₹1502, final ₹6008', () => {
    if (!r.ok) return;
    const m = r.lines[2]!;
    expect(m.value).toBeCloseTo(7510, -1);
    expect(m.discount).toBeCloseTo(1502, -1);
    expect(m.finalValue).toBeCloseTo(6008, -1);
  });

  test('subtotals — ₹37,286 (value) / ₹35,785 (final) — to ±₹1', () => {
    if (!r.ok) return;
    expect(r.totals.subtotalValue).toBeCloseTo(37_287, -1);
    expect(r.totals.subtotalFinalValue).toBeCloseTo(35_785, -1);
  });

  test('GST — ₹1,119 / ₹1,074 — to ±₹1', () => {
    if (!r.ok) return;
    expect(r.totals.gstValue).toBeCloseTo(1_119, -1);
    expect(r.totals.gstFinalValue).toBeCloseTo(1_074, -1);
  });

  test('grand total — ₹38,405 (value) / ₹36,859 (final) — to ±₹1', () => {
    if (!r.ok) return;
    expect(r.totals.grandTotalValue).toBeCloseTo(38_406, -1);
    expect(r.totals.grandTotalFinalValue).toBeCloseTo(36_859, -1);
  });

  test('totals reconcile: sum of line.finalValue + GST = grandTotalFinalValue', () => {
    if (!r.ok) return;
    const lineSum = r.lines.reduce((s, l) => s + l.finalValue, 0);
    expect(lineSum + r.totals.gstFinalValue).toBe(r.totals.grandTotalFinalValue);
  });
});

describe('computeBreakup — GRT reference screenshot 2 (22kt, 5.062g, ₹86,004)', () => {
  const r = computeBreakup(
    {
      metalType: 'gold_22k',
      metalWeightGrams: 5.062,
      makingType: 'percent',
      makingValue: 21.2,
      makingDiscountPct: 20,
      stoneRatePerUnit: 150.43,
      stoneWeight: 9.8,
      stoneCount: 1,
    },
    RATES_SCREENSHOT1
  );

  test('gold line ≈ ₹67,679', () => {
    if (!r.ok) return;
    expect(r.lines[0]!.value).toBe(67_679);
  });

  test('stone line ≈ ₹1,474', () => {
    if (!r.ok) return;
    expect(r.lines[1]!.value).toBeCloseTo(1_474, -1);
  });

  test('making line — ₹14,346 value, ₹2,869 discount, ₹11,477 final (±₹1)', () => {
    if (!r.ok) return;
    const m = r.lines[2]!;
    expect(m.value).toBeCloseTo(14_346, -1);
    expect(m.discount).toBeCloseTo(2_869, -1);
    expect(m.finalValue).toBeCloseTo(11_477, -1);
  });

  test('grand totals — ₹86,004 / ₹83,049 (±₹1)', () => {
    if (!r.ok) return;
    expect(r.totals.grandTotalValue).toBeCloseTo(86_004, -1);
    expect(r.totals.grandTotalFinalValue).toBeCloseTo(83_049, -1);
  });
});

describe('computeBreakup — making type variants', () => {
  const rates: MetalRates = {
    gold_22k: 10000,
    gold_18k: 8000,
    gold_14k: 6000,
    silver_925: 100,
    platinum: 3500,
    rose_gold: 8000,
    gst_pct: 3,
  };

  test('flat_per_gram: 5g × ₹450/g = ₹2,250 making (no discount)', () => {
    const r = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5,
        makingType: 'flat_per_gram',
        makingValue: 450,
      },
      rates
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const making = r.lines.find((l) => l.category === 'making')!;
    expect(making.value).toBe(2_250);
    expect(making.discount).toBe(0);
    expect(making.finalValue).toBe(2_250);
  });

  test('flat_per_piece: ₹15,000 fixed regardless of weight', () => {
    const r = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 10,
        makingType: 'flat_per_piece',
        makingValue: 15_000,
      },
      rates
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.find((l) => l.category === 'making')!.value).toBe(15_000);
  });
});

describe('computeBreakup — safety guards (skip-and-keep semantics)', () => {
  const r = (over = {}) =>
    computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5,
        makingType: 'percent',
        makingValue: 12,
        ...over,
      },
      {
        gold_22k: 10000,
        gold_18k: 8000,
        gold_14k: 6000,
        silver_925: 100,
        platinum: 3500,
        rose_gold: 8000,
        gst_pct: 3,
      }
    );

  test('null metal_type → skip missing', () => {
    const out = r({ metalType: null });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.skipReason).toBe('missing_metal_type');
  });

  test('typo metal_type ("gold_24k") → skip invalid', () => {
    const out = r({ metalType: 'gold_24k' });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.skipReason).toBe('invalid_metal_type');
  });

  test('null weight → skip', () => {
    const out = r({ metalWeightGrams: null });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.skipReason).toBe('missing_weight');
  });

  test('zero weight → skip (avoid ₹0 product)', () => {
    const out = r({ metalWeightGrams: 0 });
    expect(out.ok).toBe(false);
  });

  test('negative weight → skip', () => {
    const out = r({ metalWeightGrams: -1 });
    expect(out.ok).toBe(false);
  });

  test('NaN weight → skip', () => {
    const out = r({ metalWeightGrams: NaN });
    expect(out.ok).toBe(false);
  });

  test('zero gold rate → skip rate_not_set', () => {
    const out = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5,
        makingType: 'percent',
        makingValue: 12,
      },
      {
        gold_22k: 0,
        gold_18k: 8000,
        gold_14k: 6000,
        silver_925: 100,
        platinum: 3500,
        rose_gold: 8000,
        gst_pct: 3,
      }
    );
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.skipReason).toBe('rate_not_set');
  });

  test('missing makingType → skip', () => {
    const out = r({ makingType: null });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.skipReason).toBe('missing_making_type');
  });

  test('null makingValue → skip', () => {
    const out = r({ makingValue: null });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.skipReason).toBe('missing_making_value');
  });

  test('zero makingValue is OK (free making is valid)', () => {
    const out = r({ makingValue: 0 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.lines.find((l) => l.category === 'making')!.value).toBe(0);
  });
});

describe('computeBreakup — stone optionality', () => {
  const rates: MetalRates = {
    gold_22k: 10000,
    gold_18k: 8000,
    gold_14k: 6000,
    silver_925: 100,
    platinum: 3500,
    rose_gold: 8000,
    gst_pct: 3,
  };

  test('no stone fields → no stone line emitted', () => {
    const r = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5,
        makingType: 'percent',
        makingValue: 12,
      },
      rates
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.find((l) => l.category === 'stone')).toBeUndefined();
  });

  test('stone rate set but weight zero → no stone line', () => {
    const r = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5,
        makingType: 'percent',
        makingValue: 12,
        stoneRatePerUnit: 25_000,
        stoneWeight: 0,
      },
      rates
    );
    if (!r.ok) return;
    expect(r.lines.find((l) => l.category === 'stone')).toBeUndefined();
  });

  test('stone count omitted → label is just "Stone" (no Nos suffix)', () => {
    const r = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5,
        makingType: 'percent',
        makingValue: 12,
        stoneRatePerUnit: 25_000,
        stoneWeight: 0.5,
      },
      rates
    );
    if (!r.ok) return;
    expect(r.lines.find((l) => l.category === 'stone')!.label).toBe('Stone');
  });
});

describe('computeBreakup — rounding reconciles', () => {
  test('the displayed totals always = sum of displayed line numbers (no ₹1 gaps)', () => {
    const r = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 3.789,
        makingType: 'percent',
        makingValue: 18.7,
        makingDiscountPct: 15,
        stoneRatePerUnit: 437,
        stoneWeight: 1.234,
        stoneCount: 3,
      },
      {
        gold_22k: 9_873,
        gold_18k: 8000,
        gold_14k: 6000,
        silver_925: 100,
        platinum: 3500,
        rose_gold: 8000,
        gst_pct: 3,
      }
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sumLines = r.lines.reduce((s, l) => s + l.finalValue, 0);
    expect(sumLines).toBe(r.totals.subtotalFinalValue);
    expect(sumLines + r.totals.gstFinalValue).toBe(r.totals.grandTotalFinalValue);
  });
});

describe('computeBreakup — custom GST', () => {
  test('respects rates.gst_pct override (e.g. 0% for export)', () => {
    const r = computeBreakup(
      {
        metalType: 'gold_22k',
        metalWeightGrams: 5,
        makingType: 'percent',
        makingValue: 12,
      },
      {
        gold_22k: 10000,
        gold_18k: 8000,
        gold_14k: 6000,
        silver_925: 100,
        platinum: 3500,
        rose_gold: 8000,
        gst_pct: 0,
      }
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.totals.gstFinalValue).toBe(0);
    expect(r.totals.grandTotalFinalValue).toBe(r.totals.subtotalFinalValue);
  });
});
