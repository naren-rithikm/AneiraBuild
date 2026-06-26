/**
 * Map an InvoicePayload + raw Shopify orders/paid webhook payload
 * → Shiprocket Adhoc Order input.
 *
 * Pure (no IO). Tested against a photo-invoice fixture so the
 * mapping stays correct across InvoicePayload schema changes.
 *
 * Dimensions + weight: defaults from env when no per-product
 * metafield exists. Sum across all line items (one box per order
 * for now — multi-box packing is post-launch).
 */

import type { ShopifyOrderWebhook } from '@/lib/invoices/build';
import type { InvoicePayload } from '@/lib/invoices/types';
import type { ShiprocketAdhocOrderInput, ShiprocketOrderItem } from './types';

export type ShiprocketMapInput = {
  /** The raw Shopify webhook payload (stored on invoices.webhook_payload). */
  shopifyOrder: ShopifyOrderWebhook;
  /** Built invoice — has the breakup + invoice number for the comment line. */
  invoice: InvoicePayload;
  /** Pickup name registered in Shiprocket. */
  pickupLocation: string;
  /** Default per-box dimensions when no per-product metafield is set. */
  defaults: {
    lengthCm: number;
    breadthCm: number;
    heightCm: number;
    weightKg: number;
  };
  /** Optional Shiprocket channel id ("Custom" if empty). */
  channelId?: string;
};

/** "2026-06-21T08:00:00+05:30" → "2026-06-21 08:00". */
function formatOrderDate(iso: string): string {
  // We don't recompute the timezone — Shiprocket accepts a date string
  // in their local timezone. Use the order's `processed_at` directly.
  const d = new Date(iso);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function splitName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  fallback: string,
): { first: string; last: string } {
  const first = (firstName ?? '').trim();
  const last = (lastName ?? '').trim();
  if (first || last) return { first: first || fallback, last: last || '—' };
  // Shopify sometimes sends a combined name in firstName; split on
  // first space so the Shiprocket "Last Name" field is non-empty.
  const parts = fallback.trim().split(/\s+/);
  if (parts.length >= 2) {
    return { first: parts.slice(0, -1).join(' '), last: parts.slice(-1).join(' ') };
  }
  return { first: fallback || '—', last: '—' };
}

/**
 * Build the Shiprocket Adhoc payload from our invoice + Shopify order.
 * Pure. Same inputs → same output (date formatting is deterministic).
 */
export function buildAdhocOrderPayload(
  input: ShiprocketMapInput,
): ShiprocketAdhocOrderInput {
  const { shopifyOrder: order, invoice, pickupLocation, defaults } = input;

  const ship = order.shipping_address ?? order.billing_address ?? null;
  if (!ship) {
    throw new Error('shiprocket: order has no shipping or billing address');
  }
  const fullName =
    [ship.first_name, ship.last_name].filter(Boolean).join(' ').trim() ||
    invoice.buyer.name;
  const { first, last } = splitName(ship.first_name, ship.last_name, fullName);

  // Items — every line in the order. Selling price is the per-piece
  // taxable value in rupees (Shiprocket has no tax field on the
  // adhoc payload; the invoice carries the GST split separately).
  const items: ShiprocketOrderItem[] = invoice.lines.map((l, i) => {
    const lineItem = order.line_items[i];
    const units = lineItem?.quantity ?? l.quantity ?? 1;
    return {
      name: l.productTitle,
      sku: l.sku || l.productHandle || `LINE-${i + 1}`,
      units,
      selling_price: Math.round(l.taxableValuePaise / 100 / units),
    };
  });

  // Multiplier: jewellery is light, so weight scales with item count.
  // Length / breadth / height stay at the box default — one box,
  // one piece is the typical case.
  const totalUnits = items.reduce((s, it) => s + it.units, 0);

  const paidAt =
    order.processed_at || order.created_at || new Date().toISOString();

  return {
    order_id: invoice.orderId,
    order_date: formatOrderDate(paidAt),
    pickup_location: pickupLocation,

    billing_customer_name: first,
    billing_last_name: last,
    billing_address: ship.address1 ?? '',
    billing_address_2: ship.address2 ?? undefined,
    billing_city: ship.city ?? '',
    billing_pincode: ship.zip ?? '',
    billing_state: ship.province ?? '',
    billing_country: ship.country ?? 'India',
    billing_email: order.email,
    billing_phone: order.phone ?? ship.phone ?? '',

    shipping_is_billing: 1,
    order_items: items,
    payment_method: 'Prepaid',

    sub_total: Math.round(invoice.totalPaise / 100),
    length: defaults.lengthCm,
    breadth: defaults.breadthCm,
    height: defaults.heightCm,
    weight: defaults.weightKg * totalUnits,

    channel_id: input.channelId || undefined,
    comment: `Invoice ${invoice.invoiceNumber}`,
  };
}

/**
 * Map an inbound Shiprocket webhook status string to our enum.
 * Shiprocket uses 14+ status codes; we collapse to the lifecycle
 * states our shipments table tracks.
 *
 * Source: Shiprocket Webhook docs (status_id field).
 */
export function mapShiprocketStatus(
  rawStatus: string | undefined,
  statusId?: number,
): import('./types').ShipmentStatus | null {
  // status_id is the canonical field; rawStatus is human text.
  // 6  = Shipped               → in-transit
  // 7  = Delivered             → delivered
  // 8  = Cancelled             → cancelled
  // 9  = RTO Initiated         → rto-initiated
  // 10 = RTO Delivered         → rto-delivered
  // 17 = Out For Delivery      → out-for-delivery
  // 18 = Pickup Scheduled      → pickup-scheduled
  // 19 = Pickup Generated      → pickup-scheduled
  // 20 = Pickup Queued         → pickup-scheduled
  if (typeof statusId === 'number') {
    if (statusId === 6) return 'in-transit';
    if (statusId === 7) return 'delivered';
    if (statusId === 8) return 'cancelled';
    if (statusId === 9) return 'rto-initiated';
    if (statusId === 10) return 'rto-delivered';
    if (statusId === 17) return 'out-for-delivery';
    if (statusId === 18 || statusId === 19 || statusId === 20) {
      return 'pickup-scheduled';
    }
  }
  const s = (rawStatus ?? '').toLowerCase().trim();
  if (!s) return null;
  if (s.includes('delivered') && s.includes('rto')) return 'rto-delivered';
  if (s.includes('rto')) return 'rto-initiated';
  if (s.includes('cancelled') || s.includes('canceled')) return 'cancelled';
  if (s.includes('out for delivery')) return 'out-for-delivery';
  if (s.includes('delivered')) return 'delivered';
  if (s.includes('pickup')) return 'pickup-scheduled';
  if (s.includes('transit') || s.includes('shipped')) return 'in-transit';
  return null;
}
