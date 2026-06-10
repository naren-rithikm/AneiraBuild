import Link from 'next/link';
import { getSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Profile — Aneira' };

export default async function ProfilePage() {
  // TODO(shopify): wire to Customer Account API customer { firstName,
  // lastName, emailAddress, phoneNumber } query + customerUpdate mutation.
  const session = await getSession();
  const id = session.customerId
    ? session.customerId.replace(/^gid:\/\/shopify\/Customer\//, '#')
    : null;

  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Profile</span>
        <h1 className="h-display">
          Your <em>details</em>.
        </h1>
      </header>
      <div
        className="reveal"
        style={{
          marginTop: 24,
          padding: 'clamp(32px, 5vw, 56px)',
          background: 'var(--ivory)',
          borderLeft: '2px solid var(--gold)'
        }}
      >
        {id && (
          <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 20 }}>
            Customer reference: <code>{id}</code>
          </p>
        )}
        <p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--muted)', maxWidth: 540 }}>
          Name, email, and phone number sync from your Shopify customer
          profile. Edit them here once the live store is connected.
        </p>
        <div style={{ marginTop: 28 }}>
          <Link className="btn btn--secondary" href="/account">
            Back to Account <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
