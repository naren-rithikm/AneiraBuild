/**
 * Supabase Storage helpers for invoice PDFs.
 *
 * Bucket: env.INVOICE_STORAGE_BUCKET (default "invoices"). Created by
 * the operator via the Supabase Dashboard before the first webhook
 * fires — the helper does NOT auto-create it (private buckets need
 * RLS policies the dashboard sets up correctly).
 *
 * Path convention: `<order_id>.pdf` so an order is always
 * idempotently overwritten (a regenerated invoice replaces the
 * previous; same path). The `invoices.pdf_path` row stores the path
 * for audit + retrieval. Customer-facing URLs are always signed
 * (10-minute expiry by default).
 */

import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

const SIGNED_URL_TTL_SECONDS = 10 * 60;

function bucket(): string {
  return env.INVOICE_STORAGE_BUCKET;
}

/** Storage object path for an order's invoice. */
export function invoicePath(orderId: string): string {
  // Order IDs are numeric strings from Shopify webhook. Strip path
  // separators defensively so a malformed id can never escape the
  // bucket prefix.
  const safe = orderId.replace(/[^A-Za-z0-9_-]/g, '');
  return `${safe}.pdf`;
}

/**
 * Upload a rendered PDF buffer to the invoices bucket. Overwrites by
 * design (same order → same path).
 */
export async function uploadInvoicePdf(
  orderId: string,
  pdf: Buffer
): Promise<string> {
  const supabase = getSupabase();
  const path = invoicePath(orderId);
  const { error } = await supabase.storage.from(bucket()).upload(path, pdf, {
    contentType: 'application/pdf',
    upsert: true,
  });
  if (error) {
    logger.error({ err: error.message, orderId, path }, 'invoices: upload failed');
    throw new Error(`invoices: upload failed: ${error.message}`);
  }
  return path;
}

/**
 * Mint a short-lived signed URL for the customer's download button.
 * The TTL is intentionally short — refresh on each /account/orders
 * view rather than cache.
 */
export async function signedInvoiceUrl(path: string): Promise<string | null> {
  if (!path) return null;
  const supabase = getSupabase();
  const { data, error } = await supabase.storage
    .from(bucket())
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) {
    logger.warn({ err: error.message, path }, 'invoices: signed URL failed');
    return null;
  }
  return data?.signedUrl ?? null;
}
