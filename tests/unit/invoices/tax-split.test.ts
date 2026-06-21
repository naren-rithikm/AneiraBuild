import { describe, test, expect } from 'vitest';
import { computeTax, taxTotalPaise } from '@/lib/invoices/tax-split';

describe('tax-split', () => {
  test('intra-state buyer (TN→TN) → CGST 1.5 + SGST 1.5', () => {
    // Photo invoice: taxable 144,118.02 = 14_411_802 paise
    const tax = computeTax(14_411_802, '33', '33');
    expect(tax.kind).toBe('intra-state');
    if (tax.kind !== 'intra-state') throw new Error('narrow');
    expect(tax.cgstRatePercent).toBe(1.5);
    expect(tax.sgstRatePercent).toBe(1.5);
    // Sum must equal 3% of taxable (rounded) — drift-free.
    const total = tax.cgstPaise + tax.sgstPaise;
    expect(total).toBe(Math.round(14_411_802 * 0.03)); // 432354
  });

  test('inter-state buyer (TN→KA) → IGST 3', () => {
    const tax = computeTax(14_411_802, '33', '29');
    expect(tax.kind).toBe('inter-state');
    if (tax.kind !== 'inter-state') throw new Error('narrow');
    expect(tax.igstRatePercent).toBe(3);
    expect(tax.igstPaise).toBe(Math.round(14_411_802 * 0.03));
  });

  test('intra-state odd-paise drift: CGST + SGST must equal IGST equivalent', () => {
    // Pick a taxable that creates an odd half-paise to stress the
    // floor-and-remainder split.
    const taxable = 14_411_803; // 3% = 432354.09 → rounds to 432354
    const intra = computeTax(taxable, '33', '33');
    const inter = computeTax(taxable, '33', '29');
    expect(taxTotalPaise(intra)).toBe(taxTotalPaise(inter));
  });

  test('zero taxable → zero tax (both kinds)', () => {
    expect(taxTotalPaise(computeTax(0, '33', '33'))).toBe(0);
    expect(taxTotalPaise(computeTax(0, '33', '29'))).toBe(0);
  });

  test('seller state preserves leading zero (e.g. Delhi 07)', () => {
    // Delhi has code "07". Make sure string comparison works (no
    // accidental numeric coercion stripping the zero).
    const intra = computeTax(100_00, '07', '07');
    expect(intra.kind).toBe('intra-state');
    const inter = computeTax(100_00, '07', '7');
    // "07" vs "7" are not the same state code; treated inter-state.
    expect(inter.kind).toBe('inter-state');
  });
});
