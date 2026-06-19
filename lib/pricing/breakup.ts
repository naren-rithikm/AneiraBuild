/**
 * Price-breakup formula. Single source of truth for jewellery pricing
 * across the site. Both the customer-facing PDP table AND the recompute
 * job that writes `variant.price` to Shopify use this exact function —
 * the breakup grand total is, by construction, equal to what Shopify
 * charges at checkout. Transparency is a feature only when the numbers
 * reconcile to the rupee.
 *
 * Formula (locked 2026-06-19 with operator against the GRT reference
 * screenshot — verified to ±₹1):
 *
 *   metal_value     = weight_g × metal_rate_per_g
 *
 *   making_raw      = making_value × weight_g × metal_rate_per_g  (type=percent, decimal form)
 *                   = making_value × weight_g                       (type=flat_per_gram)
 *                   = making_value                                  (type=flat_per_piece)
 *
 *   making_discount = making_raw × discount_pct / 100               (when set; default 0)
 *   making_final    = making_raw - making_discount
 *
 *   stone_value     = stone_rate × stone_weight                    (when stone fields set; else 0)
 *
 *   subtotal_value  = metal_value + making_raw + stone_value       ("Value" column)
 *   subtotal_final  = metal_value + making_final + stone_value     ("Final Value" column)
 *
 *   gst_value       = round(subtotal_value × gst_pct / 100)
 *   gst_final       = round(subtotal_final × gst_pct / 100)
 *
 *   grand_total_value = round(subtotal_value + gst_value)
 *   grand_total_final = round(subtotal_final + gst_final)
 *
 * Rounding: every emitted number is rounded to nearest ₹1. Totals are
 * the sum of the displayed line values — never an independent
 * re-rounding of the unrounded internal figure — so the table always
 * "adds up" to the eye.
 *
 * Failure semantics: returns `null` when inputs are insufficient
 * (missing weight, missing metal_type, rate not set, etc.). The PDP
 * skips rendering the breakup in that case; the recompute job keeps
 * the variant's current Shopify price untouched. NEVER returns a
 * partial / NaN / zero price.
 */

export const METAL_TYPES = [
  'gold_22k',
  'gold_18k',
  'gold_14k',
  'silver_925',
  'platinum',
  'rose_gold',
] as const;

export type MetalType = (typeof METAL_TYPES)[number];

export function isMetalType(v: unknown): v is MetalType {
  return typeof v === 'string' && (METAL_TYPES as readonly string[]).includes(v);
}

/**
 * Customer-facing label per metal type. Used in the breakup table
 * "Component" column ("91.6 Gold", "18kt Gold", etc.). Mirrors Indian
 * jewellery retail convention (22kt = 91.6%, 18kt = 75%, 14kt = 58.5%).
 */
export const METAL_LABEL: Record<MetalType, string> = {
  gold_22k: '91.6 Gold',
  gold_18k: '18kt Gold',
  gold_14k: '14kt Gold',
  silver_925: '925 Silver',
  platinum: 'Platinum',
  rose_gold: 'Rose Gold',
};

export const MAKING_TYPES = [
  'percent',
  'flat_per_gram',
  'flat_per_piece',
] as const;

export type MakingType = (typeof MAKING_TYPES)[number];

export function isMakingType(v: unknown): v is MakingType {
  return typeof v === 'string' && (MAKING_TYPES as readonly string[]).includes(v);
}

export interface MetalRates {
  gold_22k: number;
  gold_18k: number;
  gold_14k: number;
  silver_925: number;
  platinum: number;
  rose_gold: number;
  /** GST percentage. Defaults to 3% for Indian jewellery (HSN 7113). */
  gst_pct: number;
}

export interface ProductPricingInputs {
  /** Metafield value verbatim. Any string; `isMetalType` narrows at
   * runtime, reporting `invalid_metal_type` for typos. */
  metalType: string | null;
  /** Grams. Required + must be > 0. */
  metalWeightGrams: number | null;
  /** `percent`, `flat_per_gram`, or `flat_per_piece`. Any string; same
   * defensive widening as `metalType` — `isMakingType` narrows at
   * runtime. */
  makingType: string | null;
  /** Interpretation depends on makingType. Required. */
  makingValue: number | null;
  /** Discount % on making charges (0-100). null treated as 0. */
  makingDiscountPct?: number | null;
  /** ₹ per stone weight unit. null = no stone. */
  stoneRatePerUnit?: number | null;
  /** Total stone weight (carats / Nos / whatever rate is per-unit-of). */
  stoneWeight?: number | null;
  /** Display unit for stone weight ("carat" | "Nos"). Cosmetic only. */
  stoneCount?: number | null;
}

export type LineCategory = 'metal' | 'stone' | 'making';

export interface BreakupLine {
  category: LineCategory;
  /** Display label, e.g. "91.6 Gold" / "Making Charges" / "901 1 Nos". */
  label: string;
  /** Rate column. null when not applicable (Making Charges row in GRT). */
  rate: number | null;
  /** Weight column. null when not applicable. */
  weight: number | null;
  /** "Value" column (pre-discount). All rounded to nearest ₹1. */
  value: number;
  /** "Discount" column. 0 = no discount on this line. */
  discount: number;
  /** "Final Value" column (post-discount). */
  finalValue: number;
}

export interface BreakupTotals {
  /** Sum of all lines, pre-discount, pre-GST. */
  subtotalValue: number;
  /** Sum of all lines, post-discount, pre-GST. */
  subtotalFinalValue: number;
  /** Sum of discount column. */
  totalDiscount: number;
  /** GST on subtotalValue. */
  gstValue: number;
  /** GST on subtotalFinalValue. */
  gstFinalValue: number;
  gstPct: number;
  /** subtotalValue + gstValue. */
  grandTotalValue: number;
  /** subtotalFinalValue + gstFinalValue. The price Shopify charges. */
  grandTotalFinalValue: number;
}

export type SkipReason =
  | 'missing_metal_type'
  | 'invalid_metal_type'
  | 'missing_weight'
  | 'rate_not_set'
  | 'missing_making_type'
  | 'invalid_making_type'
  | 'missing_making_value';

export type BreakupResult =
  | { ok: true; lines: BreakupLine[]; totals: BreakupTotals }
  | { ok: false; skipReason: SkipReason };

const DEFAULT_GST_PCT = 3;

export function computeBreakup(
  inputs: ProductPricingInputs,
  rates: MetalRates
): BreakupResult {
  // ── input validation ────────────────────────────────────────────
  if (inputs.metalType === null) return { ok: false, skipReason: 'missing_metal_type' };
  if (!isMetalType(inputs.metalType)) return { ok: false, skipReason: 'invalid_metal_type' };

  const weight = inputs.metalWeightGrams;
  if (weight === null || !Number.isFinite(weight) || weight <= 0) {
    return { ok: false, skipReason: 'missing_weight' };
  }

  const rate = rates[inputs.metalType];
  if (!Number.isFinite(rate) || rate <= 0) {
    return { ok: false, skipReason: 'rate_not_set' };
  }

  if (inputs.makingType === null) return { ok: false, skipReason: 'missing_making_type' };
  if (!isMakingType(inputs.makingType)) {
    return { ok: false, skipReason: 'invalid_making_type' };
  }

  const makingValue = inputs.makingValue;
  if (makingValue === null || !Number.isFinite(makingValue) || makingValue < 0) {
    return { ok: false, skipReason: 'missing_making_value' };
  }

  // ── computation ─────────────────────────────────────────────────
  const metalValueRaw = rate * weight;

  let makingRaw: number;
  switch (inputs.makingType) {
    case 'percent':
      makingRaw = (makingValue / 100) * weight * rate;
      break;
    case 'flat_per_gram':
      makingRaw = makingValue * weight;
      break;
    case 'flat_per_piece':
      makingRaw = makingValue;
      break;
  }

  const discountPct = numberOrZero(inputs.makingDiscountPct);
  const makingDiscountRaw = (makingRaw * discountPct) / 100;
  const makingFinalRaw = makingRaw - makingDiscountRaw;

  const stoneRate = numberOrZero(inputs.stoneRatePerUnit);
  const stoneWeight = numberOrZero(inputs.stoneWeight);
  const stoneValueRaw = stoneRate > 0 && stoneWeight > 0 ? stoneRate * stoneWeight : 0;

  const gstPct =
    Number.isFinite(rates.gst_pct) && rates.gst_pct >= 0
      ? rates.gst_pct
      : DEFAULT_GST_PCT;

  // ── rounding ────────────────────────────────────────────────────
  // Each line value is the rounded integer rupee. Totals are sums of
  // displayed values, so the table reconciles by construction (no
  // ₹1 customer-support emails).
  const metalValue = Math.round(metalValueRaw);
  const makingValueR = Math.round(makingRaw);
  const makingDiscount = Math.round(makingDiscountRaw);
  const makingFinal = makingValueR - makingDiscount; // displayed sum, not re-rounded
  const stoneValue = Math.round(stoneValueRaw);

  // ── lines (in display order: Gold → Stone → Making) ─────────────
  const lines: BreakupLine[] = [];

  lines.push({
    category: 'metal',
    label: METAL_LABEL[inputs.metalType],
    rate: Math.round(rate),
    weight,
    value: metalValue,
    discount: 0,
    finalValue: metalValue,
  });

  if (stoneValue > 0) {
    const count = numberOrZero(inputs.stoneCount);
    const label = count > 0 ? `Stone (${count} Nos)` : 'Stone';
    lines.push({
      category: 'stone',
      label,
      rate: Math.round(stoneRate),
      weight: stoneWeight,
      value: stoneValue,
      discount: 0,
      finalValue: stoneValue,
    });
  }

  lines.push({
    category: 'making',
    label: 'Making Charges',
    rate: null,
    weight: null,
    value: makingValueR,
    discount: makingDiscount,
    finalValue: makingFinal,
  });

  // ── totals ─────────────────────────────────────────────────────
  const subtotalValue = lines.reduce((s, l) => s + l.value, 0);
  const subtotalFinalValue = lines.reduce((s, l) => s + l.finalValue, 0);
  const totalDiscount = subtotalValue - subtotalFinalValue;

  const gstValue = Math.round((subtotalValue * gstPct) / 100);
  const gstFinalValue = Math.round((subtotalFinalValue * gstPct) / 100);

  const grandTotalValue = subtotalValue + gstValue;
  const grandTotalFinalValue = subtotalFinalValue + gstFinalValue;

  return {
    ok: true,
    lines,
    totals: {
      subtotalValue,
      subtotalFinalValue,
      totalDiscount,
      gstValue,
      gstFinalValue,
      gstPct,
      grandTotalValue,
      grandTotalFinalValue,
    },
  };
}

function numberOrZero(n: number | null | undefined): number {
  if (n === null || n === undefined) return 0;
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  return n;
}
