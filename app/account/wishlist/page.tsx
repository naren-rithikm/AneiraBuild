import Link from 'next/link';
import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchWishlist } from '@/lib/shopify/customer-api';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Wishlist — Aneira' };

export default async function WishlistPage() {
  const variantIds = await withCustomerAuth(fetchWishlist);

  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Your Wishlist</span>
        <h1 className="h-display"><em>Pieces</em> you saved.</h1>
      </header>

      {variantIds.length === 0 ? (
        <p className="account-empty">
          No saved pieces yet. <Link href="/shop">Browse the collection</Link> and tap the heart on any piece.
        </p>
      ) : (
        <p className="account-meta reveal">
          {variantIds.length} piece{variantIds.length === 1 ? '' : 's'} saved.
        </p>
      )}

      <p className="account-meta reveal">
        Rich wishlist grid (with product cards) ships when storefront resolves variant GIDs back to products. For now, the saved variant IDs flow into the cart on add.
      </p>
    </div>
  );
}
