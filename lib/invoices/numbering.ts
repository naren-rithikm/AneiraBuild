/**
 * Allocate the next sequential invoice number for a fiscal year.
 *
 * GST Tax Invoices (CGST Rule 46(b)) MUST carry a unique consecutive
 * serial number, not exceeding 16 characters, **per fiscal year**.
 * The sequence resets on 1 April. Gaps are technically allowed under
 * "cancelled invoices" but they require a separate cancellation note;
 * we prefer to allocate AFTER the PDF renders so the success path
 * leaves no gap.
 *
 * Atomicity: the `allocate_invoice_number` PL/pgSQL function (migration
 * 0010) does INSERT-or-UPDATE-and-return in a single transaction, so
 * two concurrent webhooks for the same FY cannot observe the same
 * value.
 *
 * Format: `<PREFIX>/<FY>/<seq4>` — e.g. `ANE/2026-27/0001`. The seq
 * pads to 4 digits up to 9999, then grows. 16-char Rule 46 limit is
 * the implicit cap (16 - 4 ANE/ - 7 2026-27/ = 5 digits left).
 *
 * Prefix configurable via INVOICE_NUMBER_PREFIX env; the FY string is
 * auto-derived (see fiscal-year.ts).
 */

import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import type { FiscalYear } from './types';

/**
 * Format the human-readable invoice number from its parts. Pure.
 */
export function formatInvoiceNumber(
  prefix: string,
  fy: FiscalYear,
  seq: number
): string {
  const padded = String(seq).padStart(4, '0');
  return `${prefix}/${fy}/${padded}`;
}

/**
 * Atomically allocate the next sequential number for the given fiscal
 * year. Returns the FORMATTED invoice number string ready to write to
 * `invoices.invoice_number`.
 */
export async function allocateInvoiceNumber(fy: FiscalYear): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('allocate_invoice_number', {
    p_fiscal_year: fy,
  });
  if (error) {
    throw new Error(`allocateInvoiceNumber: ${error.message}`);
  }
  const seq = Number(data);
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error(`allocateInvoiceNumber: invalid seq returned: ${data}`);
  }
  return formatInvoiceNumber(env.INVOICE_NUMBER_PREFIX, fy, seq);
}
