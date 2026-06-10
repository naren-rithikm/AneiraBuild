import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Addresses — Aneira' };

export default function AddressesPage() {
  // TODO(shopify): wire to Customer Account API customerAddressCreate /
  // customerAddressUpdate / customerAddressDelete once dev store live.
  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Addresses</span>
        <h1 className="h-display">
          Shipping &amp; <em>billing</em>.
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
        <p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--muted)', maxWidth: 540 }}>
          Add a shipping address to speed up checkout. Pan-India insured
          shipping is complimentary. Same-day Chennai delivery for orders
          placed before 2 PM.
        </p>
        <div style={{ marginTop: 28, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <Link className="btn btn--secondary" href="/account">
            Back to Account <span aria-hidden="true">→</span>
          </Link>
          <a
            className="btn btn--primary"
            href="mailto:hello@aneira.co?subject=Address%20setup"
          >
            Email Concierge <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </div>
  );
}
