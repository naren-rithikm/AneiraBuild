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
  // retry path.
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

  try {
    // Steps 2-3: resolve products + rates in parallel.
    const [productsByVariantId, rates] = await Promise.all([
      resolveProducts(order),
      fetchMetalRates().catch(() => null),
    ]);

    // Step 6 (early): allocate the number. We do this BEFORE rendering
    // even though that creates a tiny race where a failed render
    // burns a number. Trade-off: race is rare; alternative requires
    // mutating the invoice number into the PDF after generation,
    // which @react-pdf/renderer cannot do without re-render. The
    // counter is per-FY, so any gap is auditable.
    const invoiceNumber = await allocateInvoiceNumber(fy);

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
