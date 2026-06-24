/**
 * Jewellery price computation — driven by the store's own metafields + the
 * `metal_rates` metaobject.
 *
 *   a = material weight × material rate, minus an optional gold/material discount %
 *   b = making charge   (% of a), minus an optional making discount %
 *   c = stone charge    (a flat amount entered on the product, added as-is)
 *   subtotal = a + b + c
 *   total    = subtotal + 3% GST
 *
 * Works for any material, not just gold: the `metalType` selects a metaobject
 * rate key (gold_22, gold_18, silver, a diamond rate, …). Gold/silver are
 * priced per gram; diamonds per carat — the displayed unit (g vs ct) follows
 * the material automatically.
 *
 * `MetalRates` is the raw metaobject as a key→₹ map (e.g. { gold_22: 7000,
 * gold_18: 6000, silver: 90, lab_diamond_rate: 12000 }). A product's
 * `metalType` selects which key to use (e.g. "gold_22"). Unknown/blank material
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
  /** Optional stone material, e.g. "diamond". When set, the stone line reads
   * "<Type> charge" (so a diamond reads "Diamond charge"). */
  stoneType?: string;
  /** Optional stone weight in carats (diamonds). Shown next to the stone line
   * when present; omitted for plain stone charges. Display-only — the charge
   * itself is the flat `stoneCost`. */
  stoneWeight?: number;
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
  if (/diamond/i.test(key)) return 'Diamond';
  return key
    .replace(/_rate$/i, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Diamonds are sold by carat; metals (gold/silver/platinum) by gram. */
function unitFor(key: string): 'g' | 'ct' {
  return /diamond/i.test(key) ? 'ct' : 'g';
}

/**
 * Look up a material's rate in the metaobject map, tolerating the key-naming
 * variants operators use. A product's metal_type (e.g. "gold_22", "silver")
 * resolves whether the metaobject field key is the clean form ("gold_22",
 * "silver") OR a label-style form ("gold_22k_rate", "silver_925_rate",
 * "platinum_rate"). The EXACT key always wins, so this never overrides a value
 * that's actually present — it only fills in when the clean key is missing.
 */
function resolveRate(metalType: string, rates: MetalRates): number | undefined {
  if (rates[metalType] != null) return rates[metalType];
  const m = metalType.toLowerCase().trim();
  const tries: string[] = [`${m}_rate`];
  const g = /^gold[_-]?(\d+)/.exec(m);
  if (g) tries.push(`gold_${g[1]}k_rate`, `gold_${g[1]}k`, `gold_${g[1]}_rate`);
  if (/silver/.test(m)) tries.push('silver_925_rate', 'silver_925', 'silver_rate');
  if (/platinum/.test(m)) tries.push('platinum_rate', 'platinum_950_rate');
  if (/diamond/.test(m)) tries.push('lab_diamond_rate', 'diamond_rate', 'diamond');
  for (const t of tries) {
    if (rates[t] != null) return rates[t];
  }
  return undefined;
}

function stoneLabelFor(stoneType?: string): string {
  const t = stoneType?.trim();
  // Blank → generic "Stone charge". Set → the type replaces "Stone":
  // "diamond" → "Diamond charge", "ruby" → "Ruby charge", …
  if (!t) return 'Stone charge';
  const titled = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  return `${titled} charge`;
}

export type JewelleryBreakup = {
  metalLabel: string;
  /** Display unit for the material — 'g' for metals, 'ct' for diamonds. */
  unit: 'g' | 'ct';
  metalRate: number;
  metalWeight: number;
  /** a — material value before discount. */
  metalValue: number;
  goldDiscountPct: number;
  /** Amount knocked off the material charge by the discount. */
  goldDiscount: number;
  /** Making charge before discount. */
  makingGross: number;
  /** Always "Making charge" (the percentage lives in the maths, not the label). */
  makingLabel: string;
  makingDiscountPct: number;
  /** Amount knocked off making by the discount. */
  makingDiscount: number;
  /** b — net making charge (gross − discount). */
  making: number;
  /** c — flat stone charge. */
  stone: number;
  /** Stone line label, e.g. "Stone charge" or "Diamond charge". */
  stoneLabel: string;
  /** Stone weight in carats — 0 when not provided (plain stone charge). */
  stoneWeight: number;
  /** a + b + c. */
  subtotal: number;
  gstRate: number;
  gst: number;
  /** subtotal + GST. */
  total: number;
  /** Full (pre-discount) total, GST-inclusive — the "MRP" struck through when
   * a gold and/or making discount applies. Equals `total` when there's no
   * discount. `total < mrpTotal` ⇒ the piece is on offer. */
  mrpTotal: number;
  /** GST-inclusive amount saved by the discounts (`mrpTotal − total`). 0 when
   * nothing is discounted. */
  totalSavings: number;
};

export function computeJewelleryPrice(
  pricing: JewelleryPricing | undefined,
  rates: MetalRates | null | undefined
): JewelleryBreakup | null {
  if (!pricing) return null;
  const weight = pricing.metalWeight;
  if (!weight || weight <= 0) return null;

  // Resolve the material rate + its key.
  //  - Blank metalType → gold-first default (gold_22).
  //  - Explicit metalType → use THAT key. We never silently fall back to gold
  //    for a named material — that mislabels e.g. a silver piece as "Gold 22K"
  //    and prices it with the gold rate. If the rate is missing from the
  //    metaobject (and there's no per-product override), return null so the
  //    misconfiguration is visible (the operator just needs to add the key).
  const key = pricing.metalType?.trim() || DEFAULT_METAL_KEY;
  const override =
    pricing.metalRate != null && pricing.metalRate > 0 ? pricing.metalRate : undefined;
  const rate = override ?? (rates ? resolveRate(key, rates) : undefined);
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

  // Stone charge is a flat amount entered on the product — add it as-is.
  // Only counts when the field is actually present (else it's just 0).
  const stone = pricing.stoneCost ?? 0;

  const subtotal = metalNet + making + stone;
  const gst = subtotal * GST_RATE;
  const total = subtotal + gst;

  // Full ("MRP") total before any gold/making discount, GST-inclusive. The
  // struck-through price on the storefront when the piece is discounted.
  const mrpSubtotal = metalValue + makingGross + stone;
  const mrpTotal = mrpSubtotal * (1 + GST_RATE);
  const totalSavings = mrpTotal - total;

  const round = (n: number) => Math.round(n);
  return {
    metalLabel: metalLabelFor(key),
    unit: unitFor(key),
    metalRate: rate,
    metalWeight: weight,
    metalValue: round(metalValue),
    goldDiscountPct,
    goldDiscount: round(goldDiscount),
    makingGross: round(makingGross),
    makingLabel: 'Making charge',
    makingDiscountPct,
    makingDiscount: round(makingDiscount),
    making: round(making),
    stone: round(stone),
    stoneLabel: stoneLabelFor(pricing.stoneType),
    stoneWeight: pricing.stoneWeight ?? 0,
    subtotal: round(subtotal),
    gstRate: GST_RATE,
    gst: round(gst),
    total: round(total),
    mrpTotal: round(mrpTotal),
    totalSavings: round(totalSavings),
  };
}
