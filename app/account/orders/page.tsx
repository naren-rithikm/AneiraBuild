import Image from 'next/image';
import Link from 'next/link';
import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchOrders } from '@/lib/shopify/customer-api';
import { inr } from '@/lib/products';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Orders — Aneira' };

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
