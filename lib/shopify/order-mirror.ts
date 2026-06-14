import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { captureServer } from '@/lib/analytics/server';

type ShopifyOrderPayload = Record<string, unknown>;

function safeString(v: unknown): string | null {
  if (typeof v === 'string' && v.length > 0) return v;
  if (typeof v === 'number') return String(v);
  return null;
}

function safeNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function safeTimestamp(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * Persist a Shopify order webhook payload to Supabase. Never throws.
 *
 * Append-only — every webhook (`orders/create`, `orders/updated`,
 * `orders/fulfilled`, `orders/cancelled`) inserts a new row tagged with
 * the topic. Use `shopify_updated_at DESC LIMIT 1` to get the latest
 * snapshot for an order.
 */
export async function mirrorOrderWebhook(
  topic: string,
  payload: ShopifyOrderPayload,
): Promise<void> {
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      // Dev / unconfigured: skip silently.
      return;
    }

    const shopifyId = safeString(payload.id);
    if (!shopifyId) {
      logger.warn({ topic }, 'order-mirror: missing shopify id, skipping');
      return;
    }

    const customer = payload.customer as Record<string, unknown> | undefined;
    const totalPrice =
      typeof payload.current_total_price === 'string'
        ? payload.current_total_price
        : typeof payload.total_price === 'string'
        ? payload.total_price
        : null;
    const currency = safeString(payload.currency);

    const row = {
      shopify_id: shopifyId,
      shopify_order_number: safeString(payload.order_number),
      shopify_name: safeString(payload.name),
      shopify_topic: topic,
      shopify_created_at: safeTimestamp(payload.created_at),
      shopify_updated_at: safeTimestamp(payload.updated_at),
      shopify_processed_at: safeTimestamp(payload.processed_at),
      shopify_cancelled_at: safeTimestamp(payload.cancelled_at),
      financial_status: safeString(payload.financial_status),
      fulfillment_status: safeString(payload.fulfillment_status),
      total_price_amount: safeNumber(totalPrice),
      total_price_currency: currency,
      customer_id: customer ? safeString(customer.id) : null,
      customer_email: customer ? safeString(customer.email) : safeString(payload.email),
      data: payload,
    };

    const supabase = getSupabase();
    const { error } = await supabase.from('orders').insert(row);
    if (error) {
      logger.warn(
        { err: error.message, topic, shopifyId },
        'order-mirror: insert failed (swallowed)',
      );
    }

    // Stage K — fire a server-side PostHog `purchase` event so revenue
    // funnels stay accurate even when the client never loaded (Shopify
    // checkout redirects skip our PDP). No-op when PostHog unconfigured.
    if (topic === 'orders/create') {
      const customerId = customer?.id ? String(customer.id) : null;
      if (customerId) {
        void captureServer('purchase', customerId, {
          orderId: shopifyId,
          revenue: safeNumber(totalPrice) ?? 0,
          currency: currency ?? 'INR',
        });
      }
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'order-mirror: unexpected failure (swallowed)',
    );
  }
}
