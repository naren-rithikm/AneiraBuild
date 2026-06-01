import Link from 'next/link';
import { getSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Account — Aneira',
};

export default async function AccountPage() {
  const session = await getSession();
  const customerId = session.customerId;

  return (
    <div className="container" style={{ padding: '120px 0 80px' }}>
      <header className="reveal" style={{ marginBottom: 60 }}>
        <span className="label">Your Account</span>
        <h1 className="h-display" style={{ marginTop: 12 }}>
          Welcome <em>back</em>.
        </h1>
        {customerId ? (
          <p style={{ marginTop: 16, color: 'var(--ink-soft, #555)' }}>
            Signed in as customer {customerId.replace(/^gid:\/\/shopify\/Customer\//, '#')}
          </p>
        ) : null}
      </header>

      <nav className="account-nav reveal">
        <Link href="/account/orders" className="account-nav-item">
          <span className="label">Orders</span>
          <h3>Your purchases</h3>
          <span className="link">View orders <span>→</span></span>
        </Link>
        <Link href="/account/wishlist" className="account-nav-item">
          <span className="label">Wishlist</span>
          <h3>Saved pieces</h3>
          <span className="link">View wishlist <span>→</span></span>
        </Link>
        <Link href="/account/addresses" className="account-nav-item">
          <span className="label">Addresses</span>
          <h3>Shipping &amp; billing</h3>
          <span className="link">Manage <span>→</span></span>
        </Link>
        <form action="/api/auth/logout" method="post" className="account-nav-item">
          <span className="label">Session</span>
          <h3>Sign out</h3>
          <button type="submit" className="link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
            Sign out <span>→</span>
          </button>
        </form>
      </nav>
    </div>
  );
}
