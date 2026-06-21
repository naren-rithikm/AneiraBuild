/**
 * Indian fiscal year helpers.
 *
 * India's fiscal year (FY) runs 1 April → 31 March. GST Tax Invoices
 * MUST carry a consecutive serial number RESET per fiscal year per
 * CGST Rule 46(b); the FY string is part of the invoice number so the
 * sequence is unambiguous across years.
 *
 *   Order date 2026-05-10 → FY "2026-27"
 *   Order date 2027-03-31 → FY "2026-27"
 *   Order date 2027-04-01 → FY "2027-28"
 *
 * Time zone matters: Shopify timestamps are in UTC. An order placed
 * at 22:00 UTC on 31 March is 03:30 IST on 1 April — already next FY.
 * All FY math runs in IST (UTC+05:30).
 *
 * Pure module. No IO. Importable from client + server.
 */

import type { FiscalYear } from './types';

/** IST offset in minutes (no DST). */
const IST_OFFSET_MIN = 5 * 60 + 30;

/**
 * Shift a UTC Date to the equivalent wall-clock in IST and return its
 * (year, month, day). 1-based month so callers don't get bitten by JS's
 * 0-based monthIndex.
 */
export function toIstParts(d: Date): { year: number; month: number; day: number } {
  const ist = new Date(d.getTime() + IST_OFFSET_MIN * 60_000);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
  };
}

/**
 * Indian fiscal year for a given date. The FY label is always
 * `${start}-${end-2-digits}`, e.g. "2026-27".
 */
export function fiscalYearForDate(d: Date): FiscalYear {
  const { year, month } = toIstParts(d);
  // April (4) onward = FY starts in this calendar year.
  const start = month >= 4 ? year : year - 1;
  const end = start + 1;
  const endTail = String(end).slice(-2).padStart(2, '0');
  return `${start}-${endTail}` as FiscalYear;
}

/**
 * Format an order's "paid at" timestamp as `YYYY-MM-DD` in IST. Used
 * for both the invoice date AND the order date row on the PDF.
 */
export function istIsoDate(d: Date): string {
  const { year, month, day } = toIstParts(d);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
