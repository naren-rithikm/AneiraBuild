import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Wishlist — Aneira' };

export default function WishlistPage() {
  // TODO(shopify): hydrate from `getWishlistAction` via `lib/wishlist.ts`
  // once authenticated customer GID + Shopify variant GIDs are live. The
  // current Stage-1 wishlist backend persists variant IDs against the
  // signed-in customer's GID; the StoreProvider exposes the local set.
  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Wishlist</span>
        <h1 className="h-display">
          Saved <em>pieces</em>.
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
          Tap the heart on any piece to save it here. The wishlist follows you
          across browsers and devices once you're signed in, so the piece you
          loved on the bus arrives intact on the laptop tonight.
        </p>
        <div style={{ marginTop: 28 }}>
          <Link className="btn btn--secondary" href="/shop">
            Discover Pieces <span className="arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
