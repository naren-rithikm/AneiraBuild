/**
 * Pure webhook dispatch logic. The route handler wires in real deps
 * (Redis, `next/cache`); tests pass mocks so dispatch behaviour is
 * verifiable without IO.
 *
 * Idempotency contract:
 *   `markProcessed(webhookId) → true`  ⇒ first time we've seen this id;
 *                                          go ahead and dispatch.
 *   `markProcessed(webhookId) → false` ⇒ already processed; 200 OK, skip.
 *
 *   The route handler implements this with Upstash `SET key value NX EX`.
 *   When the webhook-id header is absent we skip dedupe (still dispatch);
 *   Shopify always sets the header in production.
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
  /**
   * Returns true if this is the first time we've seen `webhookId`. Returns
   * false if it has already been processed.
   */
  markProcessed: (webhookId: string) => Promise<boolean>;
  revalidatePath: (path: string) => void;
  revalidateTag: (tag: string) => void;
}

export async function processShopifyWebhook(
  req: Request,
  deps: WebhookDeps
): Promise<Response> {
  const hmacHeader = req.headers.get('x-shopify-hmac-sha256');
  const topic = req.headers.get('x-shopify-topic');
  const webhookId = req.headers.get('x-shopify-webhook-id');

  if (!hmacHeader) {
    return new Response('Missing HMAC', { status: 401 });
  }

  const rawBody = await req.text();
  if (!verifyShopifyWebhook(rawBody, hmacHeader, deps.secret)) {
    logger.warn({ topic, webhookId }, 'webhook: HMAC verify failed');
    return new Response('Invalid HMAC', { status: 401 });
  }

  if (!topic) {
    return new Response('Missing topic', { status: 400 });
  }

  if (webhookId) {
    const fresh = await deps.markProcessed(webhookId);
    if (!fresh) {
      logger.info({ topic, webhookId }, 'webhook: already processed, skipping');
      return new Response('OK', { status: 200 });
    }
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
  } catch (err) {
    logger.warn({ err, topic }, 'webhook: body not valid JSON');
  }

  dispatch(topic, payload, deps);
  return new Response('OK', { status: 200 });
}

const MAX_HANDLE_LENGTH = 256;

function dispatch(
  topic: string,
  payload: Record<string, unknown>,
  deps: WebhookDeps
): void {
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

    case 'app/uninstalled':
      logger.warn({ shop: payload.shop }, 'webhook: app uninstalled');
      return;

    default:
      logger.info({ topic }, 'webhook: unhandled topic (no-op)');
  }
}
