/**
 * Jewellery price computation — driven by the store's own metafields + the
 * `metal_rates` metaobject.
 *
 *   a = metal weight (g) × metal rate (₹/g), minus an optional gold discount %
 *   b = making charge   (% of a, or ₹/gram), minus an optional making discount %
 *   c = stone charge    (a flat amount entered on the product, added as-is)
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
  /** Optional discount on the gold/metal charge, as a percentage (e.g. 20 = 20% off). */
  goldDiscountPct?: number;
  /** How `makingValue` is read. Defaults to 'percent'. */
  makingType?: MakingType;
  /** Making charge — a percentage of the gold value, or ₹ per gram. */
  makingValue?: number;
  /** Optional discount on the making charge, as a percentage (e.g. 20 = 20% off). */
  makingDiscountPct?: number;
  /** Flat total stone charge (₹) for the whole piece — entered on the product
   * in Shopify and added to the total as-is. */
  stoneCost?: number;
};

/** The `metal_rates` metaobject as a raw key→₹ map. */
export type MetalRates = Record<string, number>;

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
  /** a — metal value before discount. */
  metalValue: number;
  goldDiscountPct: number;
  /** Amount knocked off the gold charge by the discount. */
  goldDiscount: number;
  /** Making charge before discount. */
  makingGross: number;
  makingLabel: string;
  makingDiscountPct: number;
  /** Amount knocked off making by the discount. */
  makingDiscount: number;
  /** b — net making charge (gross − discount). */
  making: number;
  /** c — flat stone charge. */
  stone: number;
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
  // Gold discount — a percentage off the gold charge. 0 (or unset) = no change.
  const goldDiscountPct = pricing.goldDiscountPct ?? 0;
  const goldDiscount = metalValue * (goldDiscountPct / 100);
  const metalNet = metalValue - goldDiscount;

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

  // Stone charge is a flat amount entered on the product — add it as-is.
  // Only counts when the field is actually present (else it's just 0).
  const stone = pricing.stoneCost ?? 0;

  const subtotal = metalNet + making + stone;
  const gst = subtotal * GST_RATE;
  const total = subtotal + gst;

  const round = (n: number) => Math.round(n);
  return {
    metalLabel: metalLabelFor(key),
    metalRate: rate,
    metalWeight: weight,
    metalValue: round(metalValue),
    goldDiscountPct,
    goldDiscount: round(goldDiscount),
    makingGross: round(makingGross),
    makingLabel,
    makingDiscountPct,
    makingDiscount: round(makingDiscount),
    making: round(making),
    stone: round(stone),
    subtotal: round(subtotal),
    gstRate: GST_RATE,
    gst: round(gst),
    total: round(total),
  };
}
