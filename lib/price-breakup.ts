import type { FEProduct, Spec } from './catalog-types';

export type BreakupLine = { label: string; weight?: string; value: number };

export type PriceBreakup = {
  /** Material/stone component rows (metal, diamonds, etc.). */
  components: BreakupLine[];
  /** Sum of component values. */
  materialValue: number;
  makingCharges: number;
  /** materialValue + makingCharges — the listed price before tax. */
  subtotal: number;
  /** GST applied on the subtotal. */
  gst: number;
  /** subtotal + gst. */
  finalValue: number;
  gstRate: number;
};

const GST_RATE = 0.03; // 3% on jewellery, GST-inclusive of the listed price
const MAKING_SHARE = 0.14; // making charges ≈ 14% of the listed price

const specValue = (specs: Spec[], needle: RegExp): string | undefined =>
  specs.find((s) => needle.test(s.label))?.value;

const hasStones = (p: FEProduct): boolean =>
  /diamond|stone|sapphire|emerald|ruby/i.test(
    p.specs.map((s) => `${s.label} ${s.value}`).join(' ') + ' ' + p.description
  );

/**
 * Derives a plausible price breakup from a product's existing fields. The
 * listed `price` is treated as the pre-tax subtotal (material + making); GST is
 * shown on top, matching how Indian jewellers itemise a tax invoice. No new
 * data entry required — values are computed, not stored.
 */
export function deriveBreakup(p: FEProduct): PriceBreakup {
  const subtotal = Math.round(p.price);
  const makingCharges = Math.round(subtotal * MAKING_SHARE);
  const materialValue = subtotal - makingCharges;

  const weight = specValue(p.specs, /weight/i);
  const metalLabel = specValue(p.specs, /metal/i) ?? 'Gold';

  const components: BreakupLine[] = [];
  if (hasStones(p)) {
    // Split material between metal and stones (~35% stones for stone-set pieces).
    const stoneValue = Math.round(materialValue * 0.35);
    components.push(
      { label: metalLabel, weight, value: materialValue - stoneValue },
      { label: 'Lab-grown diamonds', value: stoneValue }
    );
  } else {
    components.push({ label: metalLabel, weight, value: materialValue });
  }

  const gst = Math.round(subtotal * GST_RATE);
  return {
    components,
    materialValue,
    makingCharges,
    subtotal,
    gst,
    finalValue: subtotal + gst,
    gstRate: GST_RATE
  };
}
