'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import ProductCard from './ProductCard';
import { getRecentlyViewed, type RecentItem } from '@/lib/recently-viewed';
import type { FEProduct } from '@/lib/catalog-types';

/** Reconstruct a card-renderable FEProduct from a stored recently-viewed item. */
function toCardProduct(r: RecentItem): FEProduct {
  return {
    id: r.id,
    name: r.name,
    collection: r.collection,
    collectionKey: r.collectionKey,
    price: r.price,
    compareAtPrice: r.compareAtPrice,
    images: r.images,
    description: '',
    specs: [],
    variants: [],
    defaultVariantId: r.defaultVariantId ?? `stub:${r.id}`,
  };
}

/**
 * Homepage "Signature / Recently Viewed" section. Server-renders the Signature
 * picks (SSR-safe, good for first paint + SEO); after mount, if the visitor has
 * a browsing history in localStorage, it swaps to "Recently Viewed". New
 * visitors keep seeing the curated Signature grid.
 */
export default function RecentlyViewed({ signature }: { signature: FEProduct[] }) {
  const [recent, setRecent] = useState<RecentItem[]>([]);

  useEffect(() => {
    const items = getRecentlyViewed();
    setRecent(items);
    if (items.length === 0) return;
    // Refresh each price to the current computed value — stored prices can be
    // stale (e.g. an old ₹1 placeholder saved on an earlier visit).
    let cancelled = false;
    fetch('/api/recent-prices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handles: items.map((i) => i.id) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.prices) return;
        // Audit fix — drop items whose handles are NOT in data.prices.
        // The /api/recent-prices route returns the entry only when
        // the Shopify product still exists, so absence = deleted/
        // unpublished. Without this filter the component kept
        // rendering the stale snapshot from localStorage, which
        // routed the customer to a broken /product/<handle> page
        // (404). Only filter when the fetch succeeded — on a
        // network blip data.prices is undefined and we keep
        // whatever the user already saw.
        setRecent((prev) =>
          prev
            .filter((it) => Object.prototype.hasOwnProperty.call(data.prices, it.id))
            .map((it) => {
              const fresh = data.prices[it.id];
              return fresh
                ? { ...it, price: fresh.price, compareAtPrice: fresh.compareAtPrice }
                : it;
            })
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const showRecent = recent.length > 0;
  const products = showRecent ? recent.map(toCardProduct) : signature;

  return (
    <>
      <div className="section-head reveal">
        <div>
          <span className="label">
            {showRecent ? 'Recently Viewed' : 'Signature Pieces'}
          </span>
          <h2 className="h-display">
            {showRecent ? (
              <>
                Pieces you&apos;ve
                <br />
                recently <em>admired</em>.
              </>
            ) : (
              <>
                Chosen by hand,
                <br />
                made to <em>outlast</em>.
              </>
            )}
          </h2>
        </div>
        <Link className="link" href="/shop">
          View All Pieces <span>→</span>
        </Link>
      </div>
      <div className="products-grid" id="home-signature-grid">
        {products.map((p, i) => (
          <ProductCard key={p.id} product={p} delay={(i % 3) + 1} priority={i < 3} />
        ))}
      </div>
      <div className="signature-cta reveal">
        <Link className="btn btn--secondary" href="/shop">
          View All Pieces <span className="arrow">→</span>
        </Link>
      </div>
    </>
  );
}
