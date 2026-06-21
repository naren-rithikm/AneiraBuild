/**
 * GST tax split for jewellery (HSN 7113).
 *
 * Total GST rate: 3% (CGST 1.5% + SGST 1.5% intra-state; IGST 3% inter-state).
 *
 * Place of supply rule (Section 10 IGST Act, B2C goods): the location
 * of the buyer at the time of delivery — for online orders, the
 * shipping state. If buyer ship-state == seller state, it's intra-state
 * and we charge CGST+SGST. Otherwise inter-state → IGST.
 *
 * Money in paise. We split CGST and SGST AFTER computing the half each
 * because banker's-rounded halves on odd paise produce a 1-paise drift
 * that the receipt would show as `2161.77 + 2161.78` ≠ `4323.54`.
 * Instead we compute the full IGST equivalent and split: SGST gets the
 * floor, CGST gets the remainder. Sum is always exact.
 *
 * Pure. Determinism preserved — same input always returns same output.
 */

import type { InvoiceTax, StateCode } from './types';

/** Jewellery GST rate as decimal (3%). */
const GST_RATE = 0.03;
/** Intra-state half rate per limb (1.5%). */
const GST_HALF_RATE_PERCENT = 1.5;

/**
 * Compute the tax limb for a taxable value, picking intra- vs inter-
 * state based on whether buyer's ship-state matches seller's state.
 *
 * @param taxableValuePaise sum of line.taxableValuePaise across order
 * @param sellerStateCode   two-digit code, e.g. "33" (TN)
 * @param buyerShipStateCode two-digit code from the ship address
 */
export function computeTax(
  taxableValuePaise: number,
  sellerStateCode: StateCode,
  buyerShipStateCode: StateCode
): InvoiceTax {
  const totalGstPaise = Math.round(taxableValuePaise * GST_RATE);
  if (sellerStateCode === buyerShipStateCode) {
    // Intra-state: CGST + SGST. Split with SGST = floor(half), CGST =
    // remainder so the sum always equals totalGstPaise (no drift).
    const sgst = Math.floor(totalGstPaise / 2);
    const cgst = totalGstPaise - sgst;
    return {
      kind: 'intra-state',
      cgstRatePercent: GST_HALF_RATE_PERCENT,
      sgstRatePercent: GST_HALF_RATE_PERCENT,
      cgstPaise: cgst,
      sgstPaise: sgst,
    };
  }
  return {
    kind: 'inter-state',
    igstRatePercent: GST_RATE * 100,
    igstPaise: totalGstPaise,
  };
}

/** Total tax paid across both limbs (paise). Convenience for totals. */
export function taxTotalPaise(tax: InvoiceTax): number {
  return tax.kind === 'intra-state' ? tax.cgstPaise + tax.sgstPaise : tax.igstPaise;
}
