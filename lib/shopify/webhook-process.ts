/**
 * Pure webhook dispatch logic. The route handler wires in real deps
 * (Redis, `next/cache`); tests pass mocks so dispatch behaviour is
 * verifiable without IO.
 *
 * Idempotency contract:
 *   `markProcessed(webhookId) → true`  ⇒ first time we've seen this id;
 *                                          go ahead and dispatch.
 *   `markProcessed(webhookId) → false` ⇒ already processed; 200 OK, skip.
 *   `markProcessed(...)        throws` ⇒ dedupe layer unreachable; 503,
 *                                          Shopify retries within its 48h
 *                                          retry window.
 *
 *   The route handler implements this with Upstash `SET key value NX EX`.
 *   The `x-shopify-webhook-id` header is REQUIRED — replays of a captured
 *   webhook with the header stripped would otherwise skip dedupe entirely
 *   and re-trigger order mutations infinitely. Shopify always sends it.
 */

import 'server-only';
import { logger } from '@/lib/logger';
import { verifyShopifyWebhook } from '@/lib/shopify/webhook-verify';
import { mirrorOrderWebhook } from './order-mirror';
import {
  confirmReservationsForOrder,
  extractVariantIdsFromOrder,
  releaseReservationsForOrder,
} from '@/lib/inventory/reservations';

export interface WebhookDeps {
  secret: string;
  /** Canonical store domain (e.g. "aneira.myshopify.com"). Compared
   *  case-insensitively against the `x-shopify-shop-domain` header to
   *  reject spoofed cross-tenant webhooks. */
  expectedShopDomain: string;
  /**
   * Returns true if this is the first time we've seen `webhookId`. Returns
   * false if it has already been processed. THROWS if the dedupe layer is
   * unreachable — the route layer maps that to 503 so Shopify retries.
   */
  markProcessed: (webhookId: string) => Promise<boolean>;
  revalidatePath: (path: string, type?: 'page' | 'layout') => void;
  revalidateTag: (tag: string) => void;
}

export async function processShopifyWebhook(
  req: Request,
  deps: WebhookDeps
): Promise<Response> {
  const hmacHeader = req.headers.get('x-shopify-hmac-sha256');
  const topic = req.headers.get('x-shopify-topic');
  const webhookId = req.headers.get('x-shopify-webhook-id');
  const shopDomain = req.headers.get('x-shopify-shop-domain');

  if (!hmacHeader) {
    return new Response('Missing HMAC', { status: 401 });
  }

  const rawBody = await req.text();
  if (!verifyShopifyWebhook(rawBody, hmacHeader, deps.secret)) {
    logger.warn({ topic, webhookId }, 'webhook: HMAC verify failed');
    return new Response('Invalid HMAC', { status: 401 });
  }

  // Reject cross-tenant spoofing. HMAC alone proves the body was signed
  // with our secret, not that it came from OUR shop — a leaked secret
  // shared across stores would still pass HMAC but carry foreign shop_id.
  if (
    !shopDomain ||
    shopDomain.trim().toLowerCase() !== deps.expectedShopDomain.toLowerCase()
  ) {
    logger.warn({ topic, webhookId, shopDomain }, 'webhook: shop domain mismatch');
    return new Response('Shop domain mismatch', { status: 401 });
  }

  if (!topic) {
    return new Response('Missing topic', { status: 400 });
  }

  // Replay protection: without a stable id we cannot dedupe, so we
  // refuse the request rather than fall through (a captured webhook
  // with the header stripped would otherwise replay forever).
  if (!webhookId) {
    logger.warn({ topic }, 'webhook: missing x-shopify-webhook-id');
    return new Response('Missing webhook id', { status: 400 });
  }

  let fresh: boolean;
  try {
    fresh = await deps.markProcessed(webhookId);
  } catch (err) {
    logger.error({ err, topic, webhookId }, 'webhook: dedupe layer unreachable');
    return new Response('Dedupe unavailable, retry', { status: 503 });
  }
  if (!fresh) {
    logger.info({ topic, webhookId }, 'webhook: already processed, skipping');
    return new Response('OK', { status: 200 });
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
  } catch (err) {
    logger.warn({ err, topic }, 'webhook: body not valid JSON');
  }

  // Dispatch may be sync (most topics) or async (orders/paid awaits
  // the invoice pipeline so the work completes on Vercel before the
  // function is torn down).
  await dispatch(topic, payload, deps);
  return new Response('OK', { status: 200 });
}

const MAX_HANDLE_LENGTH = 256;

async function dispatch(
  topic: string,
  payload: Record<string, unknown>,
  deps: WebhookDeps
): Promise<void> {
  let handle: string | undefined;
  if (typeof payload.handle === 'string') {
    const trimmed = payload.handle.trim();
    if (trimmed.length > 0 && trimmed.length <= MAX_HANDLE_LENGTH) {
      handle = trimmed;
    }
  }

  switch (topic) {
    case 'products/update':
    case 'products/create':
      if (handle) deps.revalidateTag(`product-${handle}`);
      deps.revalidatePath('/shop');
      return;

    case 'products/delete':
      if (handle) deps.revalidateTag(`product-${handle}`);
      return;

    case 'collections/update':
    case 'collections/create':
      deps.revalidatePath('/shop');
      if (handle) deps.revalidatePath(`/shop/${handle}`);
      return;

    case 'collections/delete':
      if (handle) deps.revalidatePath(`/shop/${handle}`);
      deps.revalidatePath('/shop');
      return;

    case 'inventory_levels/update':
      deps.revalidateTag('inventory');
      return;

    case 'metaobjects/create':
    case 'metaobjects/update':
    case 'metaobjects/delete':
      // The daily metal/stone rates live in the `metal_rates` metaobject, and
      // every product's price is computed from them — so a single rate edit
      // must refresh the price everywhere. Revalidate the whole site under the
      // root layout (rate changes are rare — daily — so the broad sweep is
      // cheap relative to getting a stale price in front of a buyer).
      logger.info({ topic }, 'webhook: metaobject changed — revalidating catalog');
      deps.revalidatePath('/', 'layout');
      return;

    case 'orders/create': {
      logger.info({ orderId: payload.id }, 'webhook: order created');
      void mirrorOrderWebhook('orders/create', payload);
      const variantIds = extractVariantIdsFromOrder(payload);
      if (variantIds.length > 0) {
        void confirmReservationsForOrder(variantIds, String(payload.id));
      }
      return;
    }

    case 'orders/updated':
      logger.info({ orderId: payload.id }, 'webhook: order updated');
      void mirrorOrderWebhook('orders/updated', payload);
      return;

    case 'orders/fulfilled':
      logger.info({ orderId: payload.id }, 'webhook: order fulfilled');
      void mirrorOrderWebhook('orders/fulfilled', payload);
      // Invalidate the account orders page cache when fulfillment ships
      deps.revalidateTag('customer-orders');
      return;

    case 'orders/cancelled':
      logger.info({ orderId: payload.id }, 'webhook: order cancelled');
      void mirrorOrderWebhook('orders/cancelled', payload);
      void releaseReservationsForOrder(String(payload.id));
      deps.revalidateTag('customer-orders');
      return;

    case 'orders/paid': {
      // GST Tax Invoice pipeline. Fired by Shopify after the customer's
      // payment is captured. The orchestrator INSERTs first with
      // status='pending' (UNIQUE on order_id makes retries safe), then
      // renders + uploads + emails the Tax Invoice.
      //
      // We AWAIT the pipeline before returning 200 to Shopify so the
      // Vercel function isn't torn down mid-render. Typical wall-clock
      // is 2-3 s (Storefront fetch + PDF render + Supabase upload +
      // Resend send) — well inside Shopify's 5 s webhook timeout AND
      // Vercel's 60 s function budget. Even if the work exceeds 5 s
      // and Shopify retries, our HMAC + Upstash dedupe layer rejects
      // the replay so no duplicate invoice is issued.
      //
      // The orchestrator catches its own exceptions and marks the row
      // 'failed' — this await never throws to webhook-process. We
      // belt-and-braces wrap with a try anyway so a renderer crash
      // can never bubble up and cause Shopify to retry.
      logger.info({ orderId: payload.id }, 'webhook: order paid — generating invoice');
      try {
        // Lazy import so the heavy @react-pdf/renderer module doesn't
        // load on every webhook call (only orders/paid pays the cost).
        const { generateInvoiceForOrder } = await import(
          '@/lib/invoices/orchestrate'
        );
        await generateInvoiceForOrder(
          payload as unknown as Parameters<typeof generateInvoiceForOrder>[0]
        );
      } catch (err) {
        logger.error(
          {
            err: err instanceof Error ? err.message : String(err),
            orderId: payload.id,
          },
          'webhook: invoice generation crashed'
        );
      }
      // Shiprocket fulfillment — DISABLED.
      //
      // The operator installed the official Shopify Shiprocket Channel app
      // which already auto-syncs every paid Shopify order to Shiprocket
      // (and syncs fulfillment data + tracking info back via Shopify's
      // own fulfillment APIs). Running our custom orchestrator on top
      // would create a SECOND Shiprocket order per real order — double
      // AWBs, double labels, double cost, operator chaos.
      //
      // The orchestrator code (lib/shiprocket/orchestrate.ts), the
      // /admin/shipments page, and the replay endpoint all stay in the
      // tree as a fallback: an operator can still manually fire
      // `replayShipmentForOrder(orderId)` from /admin/shipments if the
      // channel app ever falls down. But the automatic call from this
      // webhook is removed.
      //
      // Customer-facing tracking on /account/orders now reads the
      // Shopify Customer Account API `order.fulfillments[*]
      // .trackingInformation` array, populated by the channel app when
      // it pushes the AWB back to Shopify. See
      // docs/SHIPROCKET-INTEGRATION-PLAN.md for the full path-A vs
      // path-B writeup.
      return;
    }

    case 'app/uninstalled':
      logger.warn({ shop: payload.shop }, 'webhook: app uninstalled');
      return;

    default:
      logger.info({ topic }, 'webhook: unhandled topic (no-op)');
  }
}
