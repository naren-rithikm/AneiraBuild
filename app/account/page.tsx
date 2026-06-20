import Link from 'next/link';
import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchCustomer, fetchOrders } from '@/lib/shopify/customer-api';
import { inr } from '@/lib/products';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Account — Aneira' };

export default async function AccountPage() {
  const { customer, recentOrders } = await withCustomerAuth(async (token) => {
    const [customer, ordersPage] = await Promise.all([
      fetchCustomer(token),
      fetchOrders(token, { first: 3 }),
    ]);
    return { customer, recentOrders: ordersPage.orders };
  });

  const firstName = customer.firstName ?? 'there';

  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Your Account</span>
        <h1 className="h-display">
          Welcome <em>back</em>, {firstName}.
        </h1>
        {customer.emailAddress && (
          <div className="account-meta">Signed in as {customer.emailAddress.emailAddress}</div>
        )}
      </header>

      <nav className="account-nav reveal" aria-label="Account sections">
        <Link href="/account/orders" className="account-nav-item">Orders</Link>
        <Link href="/account/addresses" className="account-nav-item">Addresses</Link>
        <Link href="/account/profile" className="account-nav-item">Profile</Link>
        <Link href="/account/wishlist" className="account-nav-item">Wishlist</Link>
        {/* Plain <a> for the OAuth logout round-trip — see SignInButton.tsx */}
        <a href="/api/auth/logout" className="account-nav-item">Sign out</a>
      </nav>

      <section className="account-section reveal">
        <h2>Recent orders</h2>
        {recentOrders.length === 0 ? (
          <p className="account-empty">No orders yet. <Link href="/shop">Browse pieces</Link>.</p>
        ) : (
          <ul className="account-orders-list">
            {recentOrders.map((o) => (
              <li key={o.id}>
                <Link href={`/account/orders`} className="account-order-row">
                  <div><strong>{o.name}</strong> · {new Date(o.processedAt).toLocaleDateString('en-IN')}</div>
                  <div>{inr(Number(o.totalPrice.amount))}</div>
                  <div className="account-order-status">
                    {o.fulfillmentStatus ?? 'processing'} · {o.financialStatus ?? '—'}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
