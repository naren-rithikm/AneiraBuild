import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Orders — Aneira' };

export default function OrdersPage() {
  // TODO(shopify): wire to Storefront Customer.orders(first: 20) once the dev
  // store + Customer Account API tokens land. Until then, render a branded
  // placeholder so this route doesn't 404.
  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Orders</span>
        <h1 className="h-display">
          Your <em>purchases</em>.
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
          Your orders will appear here once your first piece is on its way. Each
          piece arrives with BIS hallmark certification, an IGI / GIA report
          where applicable, and the maker's note from the atelier.
        </p>
        <div style={{ marginTop: 28 }}>
          <Link className="btn btn--secondary" href="/shop">
            Browse Collections <span className="arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
