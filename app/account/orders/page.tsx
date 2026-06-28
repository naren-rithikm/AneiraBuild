import Image from 'next/image';
import Link from 'next/link';
import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchOrders } from '@/lib/shopify/customer-api';
import { inr } from '@/lib/products';
import { getSupabase } from '@/lib/supabase';

// Map shipments.status (db enum) to a customer-friendly label + tone.
/**
 * Customer-friendly labels for shipment status. Supports BOTH:
 *  - Our internal /shipments enum (path B fallback): pending →
 *    rto-delivered, lower-case-hyphen format
 *  - Shopify's Customer Account API statuses (path A, current
 *    production source via the Shiprocket Channel app):
 *    Order.fulfillmentStatus (FULFILLED / UNFULFILLED / …) and
 *    Fulfillment.latestShipmentStatus (LABEL_PURCHASED /
 *    IN_TRANSIT / OUT_FOR_DELIVERY / DELIVERED / …). All Shopify
 *    keys are lower-cased + hyphen-substituted at the lookup site
 *    so they collide cleanly with our internal vocabulary.
 *
 * "failed" deliberately renders as "Processing" so we never tell
 * a customer the operator-side pipeline broke. Operator sees the
 * real state in /admin/shipments.
 */
const STATUS_LABEL: Record<string, { text: string; tone: string }> = {
  pending: { text: 'Processing', tone: '#888' },
  unfulfilled: { text: 'Processing', tone: '#888' },
  open: { text: 'Processing', tone: '#888' },
  'pending-fulfillment': { text: 'Processing', tone: '#888' },
  scheduled: { text: 'Preparing', tone: '#a87' },
  'order-created': { text: 'Preparing', tone: '#a87' },
  'label-purchased': { text: 'Ready to ship', tone: '#5a8' },
  'awb-assigned': { text: 'Ready to ship', tone: '#5a8' },
  'pickup-scheduled': { text: 'Pickup scheduled', tone: '#5a8' },
  confirmed: { text: 'Pickup scheduled', tone: '#5a8' },
  'in-transit': { text: 'In transit', tone: '#28a' },
  'in-progress': { text: 'In transit', tone: '#28a' },
  'out-for-delivery': { text: 'Out for delivery', tone: '#48a' },
  'attempted-delivery': { text: 'Delivery attempted', tone: '#48a' },
  delivered: { text: 'Delivered', tone: '#2a7' },
  fulfilled: { text: 'Delivered', tone: '#2a7' },
  'rto-initiated': { text: 'Returning', tone: '#c64' },
  'rto-delivered': { text: 'Returned', tone: '#a44' },
  restocked: { text: 'Returned', tone: '#a44' },
  cancelled: { text: 'Cancelled', tone: '#777' },
  failure: { text: 'Processing', tone: '#888' },
  'label-voided': { text: 'Processing', tone: '#888' },
  failed: { text: 'Processing', tone: '#888' }, // hide pipeline errors from customers
};

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Orders — Aneira' };

/** Extract the numeric tail from a Shopify GID, e.g.
 *  "gid://shopify/Order/4242" → "4242". Falls back to the input on
 *  non-GID strings so we don't break older order ids. */
function orderIdFromGid(gid: string): string {
  const tail = gid.split('/').pop();
  return tail && /^[0-9]+$/.test(tail) ? tail : gid;
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams?: { after?: string };
}) {
  const { orders, pageInfo } = await withCustomerAuth((token) =>
    fetchOrders(token, { first: 20, after: searchParams?.after ?? null }),
  );

  // Bulk-fetch shipment rows for every visible order so we can render
  // tracking inline without an N+1 query. Single SQL request, in() on
  // the numeric order ids.
  const orderIds = orders.map((o) => orderIdFromGid(o.id));
  const shipmentsByOrderId = new Map<
    string,
    {
      status: string;
      awb_code: string | null;
      courier_name: string | null;
      tracking_url: string | null;
    }
  >();
  if (orderIds.length > 0) {
    try {
      const supabase = getSupabase();
      const { data } = await supabase
        .from('shipments')
        .select('order_id, status, awb_code, courier_name, tracking_url')
        .in('order_id', orderIds);
      for (const row of data ?? []) {
        shipmentsByOrderId.set(row.order_id, {
          status: row.status,
          awb_code: row.awb_code ?? null,
          courier_name: row.courier_name ?? null,
          tracking_url: row.tracking_url ?? null,
        });
      }
    } catch {
      // Supabase down → silently fall back to no tracking info.
      // The Shopify-side order details remain visible.
    }
  }

  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Your Orders</span>
        <h1 className="h-display"><em>Every piece</em>, on its way.</h1>
      </header>

      {orders.length === 0 ? (
        <p className="account-empty">
          Your orders will appear here once your first piece is on its way. <Link href="/shop">Browse pieces</Link>.
        </p>
      ) : (
        <ul className="account-orders-list reveal">
          {orders.map((o) => {
            const items = o.lineItems.edges.map((e) => e.node);
            return (
              <li key={o.id} className="account-order-card">
                <header className="account-order-head">
                  <div><strong>{o.name}</strong></div>
                  <div>{new Date(o.processedAt).toLocaleDateString('en-IN')}</div>
                  <div>{inr(Number(o.totalPrice.amount))}</div>
                </header>
                <div className="account-order-status">
                  {o.fulfillmentStatus ?? 'processing'} · {o.financialStatus ?? '—'}
                </div>
                <ul className="account-order-items">
                  {items.map((it, i) => (
                    <li key={i}>
                      {it.image?.url && (
                        <Image
                          src={it.image.url}
                          alt={it.title}
                          width={48}
                          height={48}
                          sizes="48px"
                        />
                      )}
                      <div>
                        <div>{it.title}</div>
                        {it.variantTitle && it.variantTitle !== 'Default Title' && (
                          <div className="account-order-variant">{it.variantTitle}</div>
                        )}
                        <div>Qty {it.quantity} · {inr(Number(it.totalPrice.amount))}</div>
                      </div>
                    </li>
                  ))}
                </ul>
                {/* Shipment tracking — two sources, picked in this order:
                    (1) Shopify fulfillment data populated by the
                        Shiprocket Channel app (the current production
                        path — see docs/SHIPROCKET-INTEGRATION-PLAN.md
                        path A).
                    (2) Our custom /shipments table (fallback when an
                        operator triggers replayShipmentForOrder from
                        /admin/shipments). */}
                {(() => {
                  // Source 1 — Shopify fulfillment from Customer
                  // Account API (real, official Shopify field).
                  const fulfillment = o.fulfillments?.find(
                    (f) => (f.trackingInformation ?? []).some((t) => t?.url || t?.number),
                  );
                  const tracking = fulfillment?.trackingInformation?.find(
                    (t) => t?.url || t?.number,
                  ) ?? null;
                  if (tracking && (tracking.number || tracking.url)) {
                    const statusKey =
                      (fulfillment?.latestShipmentStatus ?? fulfillment?.status ?? '')
                        .toLowerCase()
                        .replace(/_/g, '-');
                    const label =
                      STATUS_LABEL[statusKey] ??
                      STATUS_LABEL[o.fulfillmentStatus?.toLowerCase() ?? ''] ??
                      STATUS_LABEL.pending;
                    return (
                      <div className="account-order-shipment">
                        <span
                          className="account-order-shipment-status"
                          style={{ color: label.tone }}
                        >
                          ● {label.text}
                        </span>
                        <span className="account-order-shipment-awb">
                          {tracking.number ? `AWB ${tracking.number}` : 'Shipped'}
                          {tracking.company ? ` · ${tracking.company}` : ''}
                        </span>
                        {tracking.url && (
                          <a
                            href={tracking.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="account-order-shipment-track"
                          >
                            Track shipment →
                          </a>
                        )}
                      </div>
                    );
                  }

                  // Source 2 — fallback to our /shipments table.
                  const ship = shipmentsByOrderId.get(orderIdFromGid(o.id));
                  if (!ship || !ship.awb_code) return null;
                  const fallbackLabel =
                    STATUS_LABEL[ship.status] ?? STATUS_LABEL.pending;
                  return (
                    <div className="account-order-shipment">
                      <span
                        className="account-order-shipment-status"
                        style={{ color: fallbackLabel.tone }}
                      >
                        ● {fallbackLabel.text}
                      </span>
                      <span className="account-order-shipment-awb">
                        AWB {ship.awb_code}
                        {ship.courier_name ? ` · ${ship.courier_name}` : ''}
                      </span>
                      {ship.tracking_url && (
                        <a
                          href={ship.tracking_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="account-order-shipment-track"
                        >
                          Track shipment →
                        </a>
                      )}
                    </div>
                  );
                })()}
                {/* GST Tax Invoice download link — only renders for
                    orders we've issued an invoice for. The download
                    route 302s to a freshly-signed Supabase Storage
                    URL (10 min) and verifies the customer is signed
                    in + owns the order. */}
                <div className="account-order-actions">
                  <a
                    className="account-order-invoice-link"
                    href={`/api/invoices/${orderIdFromGid(o.id)}/download`}
                  >
                    Download Tax Invoice →
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pageInfo.hasNextPage && pageInfo.endCursor && (
        <nav className="account-pagination">
          <Link href={`/account/orders?after=${encodeURIComponent(pageInfo.endCursor)}`}>
            Next page →
          </Link>
        </nav>
      )}
    </div>
  );
}
