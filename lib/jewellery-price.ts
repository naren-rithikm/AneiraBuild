/**
 * Jewellery price computation — driven by the store's own metafields + the
 * `metal_rates` metaobject.
 *
 *   a = metal weight (g) × metal rate (₹/g)        [rate chosen by metalType]
 *   b = making charge   (% of a, or ₹/gram), minus an optional making discount %
 *   c = stone charge    (stoneCarat × stoneRate, or × the store lab-diamond rate)
 *   subtotal = a + b + c
 *   total    = subtotal + 3% GST
 *
 * `MetalRates` is the raw metaobject as a key→₹ map (e.g. { gold_22: 7000,
 * gold_18: 6000, silver: 90, lab_diamond_rate: 12000 }). A product's
 * `metalType` selects which key to use (e.g. "gold_22"). Unknown/blank metal
 * falls back to gold 22K (this is a gold-first store).
 *
 * Returns null when there's no weight or no resolvable rate, so the PDP falls
 * back to the plain Shopify price.
 */

export type MakingType = 'percent' | 'per_gram';

export type JewelleryPricing = {
  /** Rate key, e.g. 'gold_22' | 'gold_18' | 'silver'. Selects the metaobject rate. */
  metalType?: string;
  /** Metal weight in grams. */
  metalWeight?: number;
  /** Explicit ₹/g override (skips the metaobject lookup). */
  metalRate?: number;
  /** How `makingValue` is read. Defaults to 'percent'. */
  makingType?: MakingType;
  /** Making charge — a percentage of the gold value, or ₹ per gram. */
  makingValue?: number;
  /** Optional discount on the making charge, as a percentage (e.g. 20 = 20% off). */
  makingDiscountPct?: number;
  /** Total stone weight in carats. */
  stoneCarat?: number;
  /** Stone price per carat (₹). Falls back to the store lab-diamond rate. */
  stoneRate?: number;
};

/** The `metal_rates` metaobject as a raw key→₹ map. */
export type MetalRates = Record<string, number>;

/** Metaobject field key used for the default stone (lab-diamond) ₹/carat rate. */
export const STONE_RATE_KEY = 'lab_diamond_rate';
/** Fallback metal key for a gold-first store when metalType is blank/unknown. */
export const DEFAULT_METAL_KEY = 'gold_22';

export const GST_RATE = 0.03;

function metalLabelFor(key: string): string {
  const m = /^gold[_-]?(\d+)/i.exec(key);
  if (m) return `Gold ${m[1]}K`;
  if (/silver/i.test(key)) return 'Silver';
  if (/platinum/i.test(key)) return 'Platinum';
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export type JewelleryBreakup = {
  metalLabel: string;
  metalRate: number;
  metalWeight: number;
  /** a — metal value. */
  metalValue: number;
  /** Making charge before discount. */
  makingGross: number;
  makingLabel: string;
  makingDiscountPct: number;
  /** Amount knocked off making by the discount. */
  makingDiscount: number;
  /** b — net making charge (gross − discount). */
  making: number;
  /** c — stone charge. */
  stone: number;
  stoneCarat: number;
  stoneRate: number;
  /** a + b + c. */
  subtotal: number;
  gstRate: number;
  gst: number;
  /** subtotal + GST. */
  total: number;
};

export function computeJewelleryPrice(
  pricing: JewelleryPricing | undefined,
  rates: MetalRates | null | undefined
): JewelleryBreakup | null {
  if (!pricing) return null;
  const weight = pricing.metalWeight;
  if (!weight || weight <= 0) return null;

  // Resolve the metal rate + its key.
  let key = DEFAULT_METAL_KEY;
  if (pricing.metalType && rates && rates[pricing.metalType] != null) {
    key = pricing.metalType;
  }
  const rate =
    pricing.metalRate != null && pricing.metalRate > 0
      ? pricing.metalRate
      : rates
        ? rates[key]
        : undefined;
  if (!rate || rate <= 0) return null;

  const metalValue = weight * rate;

  const makingType: MakingType = pricing.makingType ?? 'percent';
  const makingValue = pricing.makingValue ?? 0;
  const makingGross =
    makingType === 'per_gram' ? makingValue * weight : metalValue * (makingValue / 100);
  const makingDiscountPct = pricing.makingDiscountPct ?? 0;
  const makingDiscount = makingGross * (makingDiscountPct / 100);
  const making = makingGross - makingDiscount;
  const makingLabel =
    makingType === 'per_gram'
      ? `Making (₹${makingValue.toLocaleString('en-IN')}/g)`
      : `Making (${makingValue}%)`;

  const stoneCarat = pricing.stoneCarat ?? 0;
  const stoneRate =
    pricing.stoneRate != null && pricing.stoneRate > 0
      ? pricing.stoneRate
      : (rates?.[STONE_RATE_KEY] ?? 0);
  const stone = stoneCarat * stoneRate;

  const subtotal = metalValue + making + stone;
  const gst = subtotal * GST_RATE;
  const total = subtotal + gst;

  const round = (n: number) => Math.round(n);
  return {
    metalLabel: metalLabelFor(key),
    metalRate: rate,
    metalWeight: weight,
    metalValue: round(metalValue),
    makingGross: round(makingGross),
    makingLabel,
    makingDiscountPct,
    makingDiscount: round(makingDiscount),
    making: round(making),
    stone: round(stone),
    stoneCarat,
    stoneRate,
    subtotal: round(subtotal),
    gstRate: GST_RATE,
    gst: round(gst),
    total: round(total),
  };
}
