/**
 * Pure pricing formula. No IO, no async. Drives `lib/pricing/recompute.ts`.
 *
 * Formula (locked 2026-06-17 with operator):
 *
 *     metal_value     = metal_rate_per_g × weight_g
 *     diamond_value   = lab_diamond_rate_per_carat × carats   (0 if no stone)
 *     making          = makingChargesInr                       (flat per piece)
 *     gst             = (metal_value + making) × 0.03          (3% on metal+making)
 *     final_price     = round(metal_value + diamond_value + making + gst)
 *
 * NOTE: this matches the multiple-choice answers given at design time.
 * MUST be validated against one real LTM itemized invoice before launch
 * — three unknowns the multiple-choice didn't resolve:
 *
 *   1. Wastage / value-addition %. Many South Indian jewellers use
 *      `rate × weight × (1 + wastage%)`. Currently 0% here. If LTM
 *      uses any, every gold price is wrong by that %.
 *   2. GST scope. We apply 3% to metal+making only. If LTM applies 3%
 *      to the diamond too (single SKU final piece), we under-collect.
 *   3. Rounding granularity. Currently nearest ₹1. Some jewellers
 *      round to ₹10 or ₹100 for clean signage.
 *
 * To change any of these, edit the constants below and update
 * `compute.test.ts` with the invoice-derived expected values. Schema
 * for a future per-product wastage override is already in place
 * (metafield `wastage_pct` — read but currently ignored if absent).
 */

export const METAL_TYPES = [
  'gold_22k',
  'gold_18k',
  'gold_14k',
  'silver_925',
  'rose_gold',
  'platinum',
] as const;

export type MetalType = (typeof METAL_TYPES)[number];

export function isMetalType(value: unknown): value is MetalType {
  return typeof value === 'string' && (METAL_TYPES as readonly string[]).includes(value);
}

/**
 * Rates in INR. Metal rates are per gram, diamond rate is per carat.
 * A rate of 0 means "not set" — products using it get skipped.
 */
export interface MetalRates {
  gold_22k: number;
  gold_18k: number;
  gold_14k: number;
  silver_925: number;
  rose_gold: number;
  platinum: number;
  lab_diamond_per_carat: number;
}

export interface ProductPricingInputs {
  /** Metafield value verbatim. `null` = unset; a string is checked
   *  against `METAL_TYPES` and reported as `invalid_metal_type` if it
   *  doesn't match (typo in admin entry). */
  metalType: string | null;
  /** grams, positive. 0 / null means missing. */
  metalWeightGrams: number | null;
  /** carats, ≥ 0. null treated as 0 (no diamond). */
  diamondCarats: number | null;
  /** flat per-piece making charges in INR. null treated as 0. */
  makingChargesInr: number | null;
}

export interface PriceBreakdown {
  metalValue: number;
  diamondValue: number;
  makingCharges: number;
  gst: number;
  finalPriceInr: number;
}

export type SkipReason =
  | 'missing_metal_type'
  | 'invalid_metal_type'
  | 'missing_weight'
  | 'rate_not_set';

export type ComputeResult =
  | { ok: true; breakdown: PriceBreakdown }
  | { ok: false; skipReason: SkipReason };

const GST_RATE = 0.03;

/**
 * Compute the all-inclusive INR price for one product variant.
 *
 * Returns `{ ok: false, skipReason }` when inputs or rates are insufficient
 * — the recompute job uses this to SKIP the variant (keeping its current
 * Shopify price intact) rather than write a 0 / NaN / partial value.
 * Never throws.
 */
export function computePrice(
  inputs: ProductPricingInputs,
  rates: MetalRates
): ComputeResult {
  if (inputs.metalType === null) {
    return { ok: false, skipReason: 'missing_metal_type' };
  }
  if (!isMetalType(inputs.metalType)) {
    return { ok: false, skipReason: 'invalid_metal_type' };
  }
  const weight = inputs.metalWeightGrams;
  if (weight === null || !Number.isFinite(weight) || weight <= 0) {
    return { ok: false, skipReason: 'missing_weight' };
  }
  const metalRate = rates[inputs.metalType];
  if (!Number.isFinite(metalRate) || metalRate <= 0) {
    return { ok: false, skipReason: 'rate_not_set' };
  }

  const carats = numberOrZero(inputs.diamondCarats);
  const making = numberOrZero(inputs.makingChargesInr);
  const diamondRate = Number.isFinite(rates.lab_diamond_per_carat)
    ? rates.lab_diamond_per_carat
    : 0;

  const metalValue = round2(metalRate * weight);
  // Diamond value is zero when carats = 0 OR when the lab-diamond rate
  // has not been set yet (rate=0). Don't skip the product — gold can
  // still ship priced correctly even if the operator hasn't entered
  // the diamond rate.
  const diamondValue = round2(carats > 0 && diamondRate > 0 ? diamondRate * carats : 0);
  const makingCharges = round2(making);
  const gst = round2((metalValue + makingCharges) * GST_RATE);
  const finalPriceInr = Math.round(metalValue + diamondValue + makingCharges + gst);

  return {
    ok: true,
    breakdown: { metalValue, diamondValue, makingCharges, gst, finalPriceInr },
  };
}

function numberOrZero(n: number | null): number {
  if (n === null) return 0;
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  return n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
