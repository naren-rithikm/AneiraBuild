'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useStore } from './StoreProvider';
import { inr } from '@/lib/products';
import type { FEProduct } from '@/lib/catalog-types';

// Responsive sizes for cards rendered inside a 3-col grid on desktop /
// 2-col on tablet / 1-col on mobile. Used by next/image to pick the right
// srcset entry.
const CARD_SIZES =
  '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw';

export default function ProductCard({
  product,
  delay,
  priority,
}: {
  product: FEProduct;
  delay?: number;
  /** Set on above-the-fold cards so the first image is eagerly loaded. */
  priority?: boolean;
}) {
  const { isWished, toggleWishlist } = useStore();
  const fav = isWished(product.id);
  // Badge is icon-only; hover (desktop) or tap (mobile) reveals the label.
  const [badgeOpen, setBadgeOpen] = useState(false);
  // Sold out when no variant is available. Single-variant stub products
  // default to available: true, so this only triggers on real OOS.
  const allOos = product.variants.length > 0 && product.variants.every((v) => !v.available);

  return (
    <Link
      className={'product-card reveal' + (allOos ? ' product-card--oos' : '')}
      data-delay={delay ?? undefined}
      style={delay ? ({ ['--stagger' as string]: delay } as React.CSSProperties) : undefined}
      href={'/product/' + product.id}
      // Below-the-fold product cards: skip viewport prefetch so we don't
      // flood the main thread with PDP RSC payloads users may never click.
      // Above-the-fold (`priority`) cards keep the default prefetch.
      prefetch={priority ? undefined : false}
    >
      <div className="product-img">
        {allOos && <span className="sold-out-badge">Sold out</span>}
        {/* Suppress the bestseller badge when the piece is sold out —
            audit F12. The two badges overlap visually and conflict
            in voice ("popular!" vs "unavailable"). Sold-out wins. */}
        {product.bestseller && !allOos && (
          <button
            type="button"
            className={'product-badge' + (badgeOpen ? ' show' : '')}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setBadgeOpen((o) => !o);
            }}
            aria-label="Bestseller"
            title="Bestseller"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27Z" />
            </svg>
            <span className="product-badge-text">Bestseller</span>
          </button>
        )}
        <Image
          className="product-img-a"
          src={product.images[0]}
          alt={product.name}
          fill
          sizes={CARD_SIZES}
          priority={priority}
        />
        {product.images[1] && (
          <Image
            className="product-img-b"
            src={product.images[1]}
            alt=""
            fill
            sizes={CARD_SIZES}
          />
        )}
        <button
          className={'product-wishlist' + (fav ? ' active' : '')}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(product.id);
          }}
          aria-label={fav ? 'Remove from wishlist' : 'Add to wishlist'}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path
              d="M8 14s-6-4-6-8.5A3.5 3.5 0 0 1 8 3a3.5 3.5 0 0 1 6 2.5C14 10 8 14 8 14Z"
              stroke="currentColor"
              strokeWidth="1.2"
            />
          </svg>
        </button>
      </div>
      <div className="product-collection">{product.collection}</div>
      <div className="product-meta">
        <div className="product-name">{product.name}</div>
        <div className="product-price">{inr(product.price)}</div>
      </div>
    </Link>
  );
}
