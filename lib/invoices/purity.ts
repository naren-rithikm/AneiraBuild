/**
 * Derive the BIS hallmark purity stamp from a metal-rate key.
 *
 * BIS IS 1417 (gold) + IS 2112 (silver) + IS 13234 (platinum) define
 * the three-digit purity stamps used on Indian jewellery hallmarks:
 *
 *   24K → 999   (24 × 41.667)
 *   22K → 916
 *   18K → 750
 *   14K → 585
 *   Silver Sterling → 925
 *   Platinum 950 → 950
 *
 * Used on the invoice's "Purity" column so the customer's bill matches
 * the physical HUID stamped on the piece.
 *
 * Pure. Server-safe (no IO). Import freely.
 */

const RULES: Array<{ test: RegExp; purity: string }> = [
  { test: /^gold[_-]?24\b/i,        purity: '999' },
  { test: /^gold[_-]?22\b/i,        purity: '916' },
  { test: /^gold[_-]?18\b/i,        purity: '750' },
  { test: /^gold[_-]?14\b/i,        purity: '585' },
  { test: /^silver/i,               purity: '925' },
  { test: /^platinum/i,             purity: '950' },
  { test: /^lab[_-]?diamond/i,      purity: 'IGI' },
];

/**
 * Resolve a purity stamp for a metal key. Falls back to the trimmed
 * input itself so an operator-defined custom metal (e.g. "rose_18")
 * at least shows something meaningful on the invoice.
 */
export function purityFromMetalKey(metalKey: string | undefined | null): string {
  const k = (metalKey ?? '').trim();
  if (!k) return '';
  for (const r of RULES) {
    if (r.test.test(k)) return r.purity;
  }
  return k;
}
