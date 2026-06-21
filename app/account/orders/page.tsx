import Image from 'next/image';
import Link from 'next/link';
import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchOrders } from '@/lib/shopify/customer-api';
import { inr } from '@/lib/products';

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
