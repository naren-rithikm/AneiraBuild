/**
 * Invoice pipeline orchestrator.
 *
 * Called from the Shopify `orders/paid` webhook handler (via
 * `unstable_after` so the webhook returns 200 fast and the work runs
 * in the same function after the response is flushed).
 *
 * Steps — all idempotent:
 *   1. INSERT invoices(order_id, ...) ON CONFLICT DO NOTHING.
 *      If the row already exists → already processed, return.
 *   2. Resolve product handles + metafields for each line item.
 *   3. Fetch the day's metal rates.
 *   4. Build the InvoicePayload (pure).
 *   5. Render the PDF.
 *   6. Allocate the next invoice number (counter only burns on
 *      success — Rule 46(b) gapless serial).
 *   7. Upload PDF to Supabase Storage.
 *   8. UPDATE invoices: invoice_number, pdf_path, status='rendered'.
 *   9. Send Resend email with PDF attached + /account/orders link.
 *  10. UPDATE invoices.sent_at + status='sent'.
 *
 * Errors at any step mark the row 'failed' with the message; the
 * operator re-runs via `scripts/repair-invoice.ts`.
 */

import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import {
  fetchMetalRates,
  fetchProductByHandle,
} from '@/lib/shopify/catalog';
import { storefrontRequest, shopifyErrorMessage } from '@/lib/shopify/client';
import { GetVariantsByIdsQuery } from '@/lib/shopify/queries';
import { toFEProduct, type StorefrontProduct } from '@/lib/shopify/adapter';
import type { FEProduct } from '@/lib/catalog-types';
import { buildInvoicePayload, type ShopifyOrderWebhook } from './build';
import { renderInvoicePdf } from './pdf';
import { uploadInvoicePdf, signedInvoiceUrl } from './storage';
import { allocateInvoiceNumber } from './numbering';
import { sendInvoiceEmail } from './send';
import { fiscalYearForDate } from './fiscal-year';
import type { InvoiceSeller } from './types';

/**
 * Read the seller block from env. Refuses to return a partial seller
 * — a Tax Invoice without GSTIN is worse than no invoice (CGST Rule
 * 46(a)). Returns null and the orchestrator logs + skips.
 */
function resolveSeller(): InvoiceSeller | null {
  if (
    !env.INVOICE_SELLER_GSTIN ||
    !env.INVOICE_SELLER_LEGAL_NAME ||
    !env.INVOICE_SELLER_ADDRESS_LINE1 ||
    !env.INVOICE_SELLER_CITY ||
    !env.INVOICE_SELLER_STATE ||
    !env.INVOICE_SELLER_STATE_CODE ||
    !env.INVOICE_SELLER_PIN
  ) {
    return null;
  }
  return {
    legalName: env.INVOICE_SELLER_LEGAL_NAME,
    gstin: env.INVOICE_SELLER_GSTIN,
    addressLine1: env.INVOICE_SELLER_ADDRESS_LINE1,
    addressLine2: env.INVOICE_SELLER_ADDRESS_LINE2 ?? null,
    city: env.INVOICE_SELLER_CITY,
    state: env.INVOICE_SELLER_STATE,
    stateCode: env.INVOICE_SELLER_STATE_CODE,
    pin: env.INVOICE_SELLER_PIN,
  };
}

/**
 * Look up product handles for every line item, then fetch full FE
 * products (with pricing metafields).
 *
 * Returns a Map keyed by variant_id (stringified). Missing variants
 * are silently absent from the map — the build layer degrades each
 * unresolved line to a raw Shopify price.
 */
async function resolveProducts(
  order: ShopifyOrderWebhook
): Promise<Map<string, FEProduct>> {
  const variantIds = Array.from(
    new Set(
      order.line_items
        .map((it) => (it.variant_id != null ? String(it.variant_id) : ''))
        .filter(Boolean)
    )
  );
  if (variantIds.length === 0) return new Map();

  // Convert numeric ids to GIDs for the Storefront API node query.
  const gids = variantIds.map((id) =>
    id.startsWith('gid://') ? id : `gid://shopify/ProductVariant/${id}`
  );

  try {
    const { data, errors } = await storefrontRequest<{
      nodes: Array<{
        id: string;
        product: { handle: string } | null;
      } | null>;
    }>(GetVariantsByIdsQuery, { variables: { ids: gids } });
    if (errors) throw new Error(shopifyErrorMessage(errors, 'invoices: resolveProducts'));

    const handleByVariantId = new Map<string, string>();
    for (const node of data?.nodes ?? []) {
      if (!node?.product) continue;
      // The node id is the variant GID; the original numeric is
      // what the webhook carries. Strip the gid prefix for the map key
      // so both id formats can index.
      const numeric = node.id.split('/').pop() ?? node.id;
      handleByVariantId.set(numeric, node.product.handle);
      handleByVariantId.set(node.id, node.product.handle);
    }

    // Fetch each unique handle once (jewellery orders are small —
    // usually 1-2 items — so serial is fine).
    const productByHandle = new Map<string, FEProduct>();
    for (const handle of new Set(handleByVariantId.values())) {
      const raw = await fetchProductByHandle(handle);
      if (raw) productByHandle.set(handle, toFEProduct(raw as StorefrontProduct));
    }

    const byVariantId = new Map<string, FEProduct>();
    for (const [vid, handle] of handleByVariantId) {
      const fe = productByHandle.get(handle);
      if (fe) byVariantId.set(vid, fe);
    }
    return byVariantId;
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'invoices: product resolution failed; falling back to plain prices'
    );
    return new Map();
  }
}

/**
 * The single entry point called by the webhook handler. SAFE to call
 * twice (returns immediately on the second call thanks to the
 * order_id UNIQUE on the invoices row).
 */
export async function generateInvoiceForOrder(
  order: ShopifyOrderWebhook
): Promise<void> {
  const supabase = getSupabase();
  const orderId = String(order.id);
  const orderName = order.name || `#${orderId}`;

  const seller = resolveSeller();
  if (!seller) {
    logger.error(
      { orderId },
      'invoices: seller block not configured — set INVOICE_SELLER_* env'
    );
    return;
  }

  const paidAt = order.processed_at || order.created_at || new Date().toISOString();
  const fy = fiscalYearForDate(new Date(paidAt));

  // Step 1: claim the order. ON CONFLICT DO NOTHING returns no row if
  // the order already has an invoices entry → idempotent webhook
  // retry path. The full webhook payload is persisted alongside so a
  // failed render can be re-driven later via replayInvoiceForOrder
  // without re-fetching from Shopify.
  const { data: claimed, error: claimErr } = await supabase
    .from('invoices')
    .insert({
      order_id: orderId,
      order_name: orderName,
      customer_email: order.email ?? '',
      customer_name: [
        order.billing_address?.first_name,
        order.billing_address?.last_name,
      ]
        .filter(Boolean)
        .join(' ') || (order.email ?? '—'),
      fiscal_year: fy,
      subtotal_paise: 0,
      total_paise: 0,
      status: 'pending',
      webhook_payload: order as unknown as Record<string, unknown>,
    })
    .select('id')
    .maybeSingle();

  if (claimErr) {
    // 23505 = unique_violation → already processed.
    if (claimErr.code === '23505') {
      logger.info({ orderId }, 'invoices: already processed (unique violation)');
      return;
    }
    logger.error(
      { err: claimErr.message, orderId },
      'invoices: claim insert failed'
    );
    return;
  }
  if (!claimed) {
    logger.info({ orderId }, 'invoices: already processed (no insert)');
    return;
  }
  const rowId = claimed.id;

  await renderAndDeliver(rowId, order, seller, fy);
}

/**
 * Core render + upload + email pipeline. Extracted so it can be
 * driven from both the first-time webhook flow AND the manual
 * replay flow without duplicating the failure-handling shell.
 *
 * Marks the invoices row 'sent' on success, 'failed' on any
 * exception with the error message persisted. Safe to call
 * repeatedly for the same `rowId` — re-uses an existing
 * invoice_number when present so Rule 46(b) gapless serial is
 * preserved across replays.
 */
async function renderAndDeliver(
  rowId: string,
  order: ShopifyOrderWebhook,
  seller: InvoiceSeller,
  fy: ReturnType<typeof fiscalYearForDate>
): Promise<void> {
  const supabase = getSupabase();
  const orderId = String(order.id);

  try {
    // Steps 2-3: resolve products + rates in parallel.
    const [productsByVariantId, rates] = await Promise.all([
      resolveProducts(order),
      fetchMetalRates().catch(() => null),
    ]);

    // Step 6 (early): allocate the number. Re-uses an existing
    // invoice_number on the row when present (replay path) so we
    // don't burn a fresh number on every retry — Rule 46(b) gapless
    // serial preserved. New rows hit the atomic RPC.
    const { data: existingNumberRow } = await supabase
      .from('invoices')
      .select('invoice_number')
      .eq('id', rowId)
      .maybeSingle();
    const invoiceNumber =
      existingNumberRow?.invoice_number ?? (await allocateInvoiceNumber(fy));

    // Step 4: build payload.
    const payload = buildInvoicePayload({
      order,
      productsByVariantId,
      rates,
      seller,
      hsn: env.INVOICE_HSN_CODE,
      invoiceNumber,
    });

    // Step 5: render PDF.
    const pdf = await renderInvoicePdf(payload);

    // Step 7: upload.
    const path = await uploadInvoicePdf(orderId, pdf);

    // Step 8: persist totals + number + path.
    const { error: updErr } = await supabase
      .from('invoices')
      .update({
        invoice_number: invoiceNumber,
        subtotal_paise: payload.subtotalPaise,
        cgst_paise:
          payload.tax.kind === 'intra-state' ? payload.tax.cgstPaise : 0,
        sgst_paise:
          payload.tax.kind === 'intra-state' ? payload.tax.sgstPaise : 0,
        igst_paise:
          payload.tax.kind === 'inter-state' ? payload.tax.igstPaise : 0,
        shipping_paise: payload.shippingPaise,
        total_paise: payload.totalPaise,
        pdf_path: path,
        status: 'rendered',
        rendered_at: new Date().toISOString(),
      })
      .eq('id', rowId);
    if (updErr) throw new Error(`invoices: update failed: ${updErr.message}`);

    // Step 9: email.
    const accountLink = `${env.NEXT_PUBLIC_SITE_URL}/account/orders/${encodeURIComponent(
      orderId
    )}`;
    await sendInvoiceEmail(payload, pdf, accountLink);

    // Step 10: mark sent.
    await supabase
      .from('invoices')
      .update({
        status: 'sent',
        sent_at: new Date().toISOString(),
      })
      .eq('id', rowId);

    logger.info(
      {
        orderId,
        invoiceNumber,
        totalPaise: payload.totalPaise,
      },
      'invoices: sent'
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err: message, orderId }, 'invoices: pipeline failed');
    await supabase
      .from('invoices')
      .update({ status: 'failed', error: message })
      .eq('id', rowId);
  }
}

/**
 * Operator-driven replay. Reads the stored `webhook_payload` from the
 * existing invoices row and re-runs the render → upload → email
 * pipeline. Use cases:
 *
 *   - Resend failed mid-render (Supabase Storage timeout, Resend
 *     down, missing env var) — row sits at status='failed'.
 *   - Customer didn't receive the email (typo on their end, address
 *     bounced) — operator re-fires after fixing.
 *   - Forced rebuild after a metafield correction on the product
 *     (e.g. wrong weight was on the original render).
 *
 * Returns a structured result so the admin UI can surface success /
 * failure without scraping logs.
 *
 * Idempotency: if the invoice_number was already allocated, it is
 * re-used. The PDF object path is deterministic (orderId.pdf) so
 * Supabase Storage overwrites cleanly. Resend may double-send if
 * the operator hits replay multiple times — that's the intended
 * "resend invoice" behaviour, not a bug.
 */
export async function replayInvoiceForOrder(orderId: string): Promise<{
  ok: boolean;
  error?: string;
  invoiceNumber?: string | null;
}> {
  const supabase = getSupabase();
  const seller = resolveSeller();
  if (!seller) {
    return { ok: false, error: 'Seller block not configured (INVOICE_SELLER_* env vars).' };
  }

  const { data: row, error: readErr } = await supabase
    .from('invoices')
    .select('id, webhook_payload, invoice_number, fiscal_year')
    .eq('order_id', orderId)
    .maybeSingle();

  if (readErr) return { ok: false, error: `read failed: ${readErr.message}` };
  if (!row) return { ok: false, error: 'No invoice row for that order.' };
  if (!row.webhook_payload) {
    return {
      ok: false,
      error:
        'No webhook payload stored on this row. This row predates the replay column — re-fire the webhook from Shopify Admin → Settings → Notifications → Webhooks → Recent deliveries instead.',
    };
  }

  const order = row.webhook_payload as unknown as ShopifyOrderWebhook;
  const fy = (row.fiscal_year ||
    (() => {
      const paidAt = order.processed_at || order.created_at || new Date().toISOString();
      return fiscalYearForDate(new Date(paidAt));
    })()) as ReturnType<typeof fiscalYearForDate>;

  // Reset row state. Keep invoice_number if it was already allocated
  // — renderAndDeliver will re-use it so the FY sequence stays gapless.
  await supabase
    .from('invoices')
    .update({ status: 'pending', error: null })
    .eq('id', row.id);

  await renderAndDeliver(row.id, order, seller, fy);

  // Read final state to report back to the operator.
  const { data: after } = await supabase
    .from('invoices')
    .select('status, invoice_number, error')
    .eq('id', row.id)
    .maybeSingle();
  if (!after) return { ok: false, error: 'Row vanished after replay.' };
  return {
    ok: after.status === 'sent',
    error: after.status === 'sent' ? undefined : (after.error ?? 'Unknown failure'),
    invoiceNumber: after.invoice_number ?? null,
  };
}

/**
 * Mint a fresh signed URL for the customer-facing download button.
 * Returns null when there is no invoice for the order, or the upload
 * has not happened yet.
 */
export async function downloadUrlForOrder(orderId: string): Promise<string | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('invoices')
    .select('pdf_path, customer_email')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error || !data?.pdf_path) return null;
  return signedInvoiceUrl(data.pdf_path);
}
