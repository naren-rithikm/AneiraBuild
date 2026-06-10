import Link from 'next/link';
import { getSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Account — Aneira'
};

function shortCustomerId(gid: string | undefined): string | null {
  if (!gid) return null;
  return gid.replace(/^gid:\/\/shopify\/Customer\//, '#');
}

export default async function AccountPage() {
  const session = await getSession();
  const id = shortCustomerId(session.customerId);

  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Your Account</span>
        <h1 className="h-display">
          Welcome <em>back</em>.
        </h1>
        {id ? <div className="account-meta">Signed in as customer {id}</div> : null}
      </header>

      <nav className="account-nav reveal" aria-label="Account sections">
        <Link href="/account/orders" className="account-nav-item">
          <span className="label">Orders</span>
          <h3>Your purchases</h3>
          <span className="link">
            View orders <span aria-hidden="true">→</span>
          </span>
        </Link>
        <Link href="/account/wishlist" className="account-nav-item">
          <span className="label">Wishlist</span>
          <h3>Saved pieces</h3>
          <span className="link">
            View wishlist <span aria-hidden="true">→</span>
          </span>
        </Link>
        <Link href="/account/addresses" className="account-nav-item">
          <span className="label">Addresses</span>
          <h3>Shipping &amp; billing</h3>
          <span className="link">
            Manage <span aria-hidden="true">→</span>
          </span>
        </Link>
        <Link href="/account/profile" className="account-nav-item">
          <span className="label">Profile</span>
          <h3>Your details</h3>
          <span className="link">
            Edit profile <span aria-hidden="true">→</span>
          </span>
        </Link>
        <form
          action="/api/auth/logout"
          method="post"
          className="account-nav-item"
          style={{ border: 0, padding: 0, background: 'transparent' }}
        >
          <button
            type="submit"
            className="account-nav-item"
            style={{
              all: 'unset',
              display: 'block',
              cursor: 'pointer',
              padding: 'inherit'
            }}
          >
            <span className="label">Session</span>
            <h3>Sign out</h3>
            <span className="link">
              Sign out <span aria-hidden="true">→</span>
            </span>
          </button>
        </form>
      </nav>
    </div>
  );
}
