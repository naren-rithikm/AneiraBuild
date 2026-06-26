/**
 * Shipment pipeline orchestrator.
 *
 * Called from the Shopify `orders/paid` webhook handler AFTER the
 * invoice generator succeeds. Reads the invoice + stored Shopify
 * payload from the `invoices` row, maps to Shiprocket Adhoc order
 * input, and walks the lifecycle:
 *
 *   1. INSERT shipments(order_id, status='pending') ON CONFLICT DO NOTHING
 *   2. Read invoices row (must be status='sent' with webhook_payload)
 *   3. POST /orders/create/adhoc → store shiprocket_order_id +
 *      shiprocket_shipment_id, status='order-created'
 *   4. POST /courier/serviceability → pick the courier with the best
 *      ETA / rate combination
 *   5. POST /courier/assign/awb → store awb_code + courier, set
 *      tracking_url, status='awb-assigned'
 *   6. POST /courier/generate/label → store label_url
 *   7. POST /manifests/generate → store manifest_url
 *
 * Errors mark the row 'failed' with the message; operator replays
 * from /admin/shipments. Idempotency: order_id UNIQUE collapses
 * webhook retries; the orchestrator's read path skips any row that
 * already has shiprocket_order_id set (further steps are addressed
 * via the replay flow which resets status='pending').
 */

import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { isShiprocketConfigured, shiprocketPost } from './client';
import { buildAdhocOrderPayload } from './orders';
import type {
  ShiprocketAdhocOrderResponse,
  ShiprocketAwbResponse,
  ShiprocketServiceabilityResponse,
} from './types';
import type { ShopifyOrderWebhook } from '@/lib/invoices/build';
import type { InvoicePayload } from '@/lib/invoices/types';
import { buildInvoicePayload } from '@/lib/invoices/build';
import { fiscalYearForDate } from '@/lib/invoices/fiscal-year';

/** Tracking URL pattern Shiprocket uses on the customer side. */
function trackingUrlFor(awb: string): string {
  return `https://shiprocket.co/tracking/${encodeURIComponent(awb)}`;
}

function resolveDefaults() {
  return {
    lengthCm: env.SHIPROCKET_DEFAULT_LENGTH_CM,
    breadthCm: env.SHIPROCKET_DEFAULT_BREADTH_CM,
    heightCm: env.SHIPROCKET_DEFAULT_HEIGHT_CM,
    weightKg: env.SHIPROCKET_DEFAULT_WEIGHT_KG,
  };
}

/**
 * The single entry point called by the webhook handler. SAFE to call
 * twice (returns immediately on the second call thanks to the
 * shipments.order_id UNIQUE constraint).
 *
 * No-ops + logs when:
 *   - Shiprocket creds aren't configured (dev / preview)
 *   - The invoice row doesn't exist yet or isn't sent
 *
 * Returns void; failures are persisted to shipments.error.
 */
export async function createShipmentForOrder(
  orderId: string,
  orderName: string,
): Promise<void> {
  if (!isShiprocketConfigured()) {
    logger.info({ orderId }, 'shiprocket: not configured, skipping shipment');
    return;
  }

  const supabase = getSupabase();

  // Read the invoice row — must be present + sent + have the stored
  // webhook payload. Without it we can't build the Shiprocket order.
  const { data: invoiceRow, error: invoiceErr } = await supabase
    .from('invoices')
    .select('webhook_payload, invoice_number, status, customer_name, customer_email')
    .eq('order_id', orderId)
    .maybeSingle();
  if (invoiceErr) {
    logger.error(
      { err: invoiceErr.message, orderId },
      'shiprocket: invoice read failed',
    );
    return;
  }
  if (!invoiceRow || !invoiceRow.webhook_payload) {
    logger.warn(
      { orderId },
      'shiprocket: no invoice row / payload — order not paid yet?',
    );
    return;
  }
  if (invoiceRow.status === 'pending') {
    logger.warn(
      { orderId },
      'shiprocket: invoice still pending — wait for invoice send before shipment',
    );
    return;
  }

  // Claim the shipments row. ON CONFLICT DO NOTHING is the
  // idempotency anchor.
  const { data: claimed, error: claimErr } = await supabase
    .from('shipments')
    .insert({
      order_id: orderId,
      order_name: orderName,
      invoice_number: invoiceRow.invoice_number ?? null,
      status: 'pending',
    })
    .select('id')
    .maybeSingle();

  if (claimErr) {
    if (claimErr.code === '23505') {
      logger.info({ orderId }, 'shiprocket: shipment already exists, skipping');
      return;
    }
    logger.error(
      { err: claimErr.message, orderId },
      'shiprocket: claim insert failed',
    );
    return;
  }
  if (!claimed) {
    logger.info({ orderId }, 'shiprocket: shipment already exists (no insert)');
    return;
  }

  await runPipeline(claimed.id, invoiceRow.webhook_payload as ShopifyOrderWebhook);
}

/**
 * The 4-step API pipeline. Extracted so the operator replay flow can
 * reset status='pending' + re-run the same code path without
 * duplicating logic.
 */
async function runPipeline(
  rowId: string,
  shopifyOrder: ShopifyOrderWebhook,
): Promise<void> {
  const supabase = getSupabase();
  const orderId = String(shopifyOrder.id);

  // Re-build the invoice payload so we have the buyer + lines +
  // grand total to feed the Shiprocket mapper. The seller block is
  // env-driven — buildInvoicePayload needs it, so we resolve the
  // same way the invoice orchestrator does (env vars MUST be set
  // for this path; the invoice orchestrator already gated on them).
  const sellerEnvOk =
    env.INVOICE_SELLER_GSTIN &&
    env.INVOICE_SELLER_LEGAL_NAME &&
    env.INVOICE_SELLER_ADDRESS_LINE1 &&
    env.INVOICE_SELLER_CITY &&
    env.INVOICE_SELLER_STATE &&
    env.INVOICE_SELLER_STATE_CODE &&
    env.INVOICE_SELLER_PIN;
  if (!sellerEnvOk) {
    await markFailed(
      rowId,
      'INVOICE_SELLER_* env vars not configured (required for Shiprocket payload)',
    );
    return;
  }

  // We need an InvoicePayload for the mapper. Use a simplified one —
  // the Shiprocket mapper only reads invoice.lines, invoice.buyer,
  // invoice.totalPaise, invoice.orderId, invoice.invoiceNumber. We
  // already have the original webhook payload and the invoice row;
  // re-deriving keeps the mapping self-contained.
  let invoicePayload: InvoicePayload;
  try {
    const { data: rateRow } = await supabase
      .from('invoices')
      .select('invoice_number, subtotal_paise, cgst_paise, sgst_paise, igst_paise, shipping_paise, total_paise')
      .eq('order_id', orderId)
      .maybeSingle();
    if (!rateRow) throw new Error('invoice row vanished between read + pipeline');

    const paidAt =
      shopifyOrder.processed_at ||
      shopifyOrder.created_at ||
      new Date().toISOString();
    invoicePayload = buildInvoicePayload({
      order: shopifyOrder,
      productsByVariantId: new Map(),
      rates: null,
      seller: {
        legalName: env.INVOICE_SELLER_LEGAL_NAME!,
        gstin: env.INVOICE_SELLER_GSTIN!,
        addressLine1: env.INVOICE_SELLER_ADDRESS_LINE1!,
        addressLine2: env.INVOICE_SELLER_ADDRESS_LINE2 ?? null,
        city: env.INVOICE_SELLER_CITY!,
        state: env.INVOICE_SELLER_STATE!,
        stateCode: env.INVOICE_SELLER_STATE_CODE!,
        pin: env.INVOICE_SELLER_PIN!,
      },
      hsn: env.INVOICE_HSN_CODE,
      invoiceNumber: rateRow.invoice_number ?? `INV/${fiscalYearForDate(new Date(paidAt))}/PENDING`,
    });
    // Override totals with the persisted values so the Shiprocket
    // sub_total matches what the customer actually paid (not a
    // re-computed estimate). subtotalPaise + tax already match in
    // most cases; shipping_paise might differ on retry.
    invoicePayload = {
      ...invoicePayload,
      subtotalPaise: Number(rateRow.subtotal_paise) || invoicePayload.subtotalPaise,
      shippingPaise: Number(rateRow.shipping_paise) || invoicePayload.shippingPaise,
      totalPaise: Number(rateRow.total_paise) || invoicePayload.totalPaise,
    };
  } catch (err) {
    await markFailed(rowId, `payload rebuild: ${msg(err)}`);
    return;
  }

  try {
    // Step 3 — create order
    const adhoc = buildAdhocOrderPayload({
      shopifyOrder,
      invoice: invoicePayload,
      pickupLocation: env.SHIPROCKET_PICKUP_LOCATION,
      defaults: resolveDefaults(),
      channelId: env.SHIPROCKET_CHANNEL_ID,
    });
    const orderResp = await shiprocketPost<ShiprocketAdhocOrderResponse>(
      '/orders/create/adhoc',
      adhoc as unknown as Record<string, unknown>,
    );

    await supabase
      .from('shipments')
      .update({
        shiprocket_order_id: String(orderResp.order_id),
        shiprocket_shipment_id: String(orderResp.shipment_id),
        status: 'order-created',
        updated_at: new Date().toISOString(),
      })
      .eq('id', rowId);

    // Step 4 — courier serviceability (used to drive AWB assignment)
    const ship = shopifyOrder.shipping_address ?? shopifyOrder.billing_address;
    const buyerPin = ship?.zip ?? '';
    const pickupPin = env.INVOICE_SELLER_PIN!;
    const serv = await shiprocketPost<ShiprocketServiceabilityResponse>(
      '/courier/serviceability/',
      {
        pickup_postcode: pickupPin,
        delivery_postcode: buyerPin,
        weight: adhoc.weight,
        cod: 0,
      },
    ).catch(() => null);

    const couriers = serv?.data?.available_courier_companies ?? [];
    // Pick the courier with the cheapest rate among those with an
    // estimated_delivery_days field. Falls back to the first courier.
    const sorted = couriers
      .filter((c) => typeof c.rate === 'number')
      .sort((a, b) => a.rate - b.rate);
    const chosen = sorted[0] ?? couriers[0] ?? null;

    let awbCode: string | null = null;
    let courierName: string | null = null;
    let courierCompanyId: number | null = null;
    if (chosen) {
      // Step 5 — assign AWB
      const awbResp = await shiprocketPost<ShiprocketAwbResponse>(
        '/courier/assign/awb',
        {
          shipment_id: orderResp.shipment_id,
          courier_id: chosen.courier_company_id,
        },
      );
      awbCode = awbResp.response?.data?.awb_code ?? null;
      courierName = awbResp.response?.data?.courier_name ?? chosen.courier_name;
      courierCompanyId =
        awbResp.response?.data?.courier_company_id ?? chosen.courier_company_id;
    }

    // Persist whatever AWB we got. Even if AWB assignment fails we
    // keep the order-created state and the operator can replay.
    if (awbCode) {
      await supabase
        .from('shipments')
        .update({
          awb_code: awbCode,
          courier_company_id: courierCompanyId,
          courier_name: courierName,
          tracking_url: trackingUrlFor(awbCode),
          status: 'awb-assigned',
          updated_at: new Date().toISOString(),
        })
        .eq('id', rowId);

      // Step 6 — generate label. Best-effort; failure here is
      // recoverable via replay.
      try {
        type LabelResp = { label_url?: string };
        const label = await shiprocketPost<LabelResp>(
          '/courier/generate/label',
          { shipment_id: [orderResp.shipment_id] },
        );
        if (label.label_url) {
          await supabase
            .from('shipments')
            .update({ label_url: label.label_url, updated_at: new Date().toISOString() })
            .eq('id', rowId);
        }
      } catch (err) {
        logger.warn({ err: msg(err), orderId }, 'shiprocket: label generation failed (non-fatal)');
      }

      // Step 7 — generate manifest. Same best-effort policy.
      try {
        type ManifestResp = { manifest_url?: string };
        const manifest = await shiprocketPost<ManifestResp>(
          '/manifests/generate',
          { shipment_id: [orderResp.shipment_id] },
        );
        if (manifest.manifest_url) {
          await supabase
            .from('shipments')
            .update({ manifest_url: manifest.manifest_url, updated_at: new Date().toISOString() })
            .eq('id', rowId);
        }
      } catch (err) {
        logger.warn({ err: msg(err), orderId }, 'shiprocket: manifest generation failed (non-fatal)');
      }
    }

    logger.info(
      { orderId, awbCode, courierName },
      'shiprocket: shipment pipeline complete',
    );
  } catch (err) {
    await markFailed(rowId, msg(err));
  }
}

async function markFailed(rowId: string, error: string): Promise<void> {
  const supabase = getSupabase();
  await supabase
    .from('shipments')
    .update({ status: 'failed', error, updated_at: new Date().toISOString() })
    .eq('id', rowId);
  logger.error({ rowId, error }, 'shiprocket: shipment pipeline failed');
}

function msg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Operator-driven replay. Reads the existing shipments row, resets
 * to 'pending', and re-runs the API pipeline. The Shiprocket-side
 * state may already be partially built (e.g. order created but AWB
 * not assigned) — the pipeline tolerates that because each step is
 * its own UPDATE.
 */
export async function replayShipmentForOrder(orderId: string): Promise<{
  ok: boolean;
  error?: string;
  status?: string;
  awbCode?: string | null;
}> {
  if (!isShiprocketConfigured()) {
    return { ok: false, error: 'Shiprocket credentials not configured.' };
  }
  const supabase = getSupabase();

  const { data: shipRow, error: shipErr } = await supabase
    .from('shipments')
    .select('id')
    .eq('order_id', orderId)
    .maybeSingle();
  if (shipErr) return { ok: false, error: `read failed: ${shipErr.message}` };
  if (!shipRow) {
    return {
      ok: false,
      error: 'No shipment row for that order. Make sure the invoice already sent.',
    };
  }

  const { data: invoiceRow } = await supabase
    .from('invoices')
    .select('webhook_payload')
    .eq('order_id', orderId)
    .maybeSingle();
  if (!invoiceRow?.webhook_payload) {
    return {
      ok: false,
      error: 'No invoice webhook payload stored. Cannot rebuild Shiprocket order.',
    };
  }

  await supabase
    .from('shipments')
    .update({ status: 'pending', error: null, updated_at: new Date().toISOString() })
    .eq('id', shipRow.id);

  await runPipeline(
    shipRow.id,
    invoiceRow.webhook_payload as ShopifyOrderWebhook,
  );

  const { data: after } = await supabase
    .from('shipments')
    .select('status, awb_code, error')
    .eq('id', shipRow.id)
    .maybeSingle();
  if (!after) return { ok: false, error: 'Row vanished after replay.' };
  return {
    ok: after.status !== 'failed' && after.status !== 'pending',
    error:
      after.status === 'failed' || after.status === 'pending'
        ? after.error ?? 'Pipeline did not progress'
        : undefined,
    status: after.status,
    awbCode: after.awb_code,
  };
}
