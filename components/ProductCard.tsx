'use client';

import Image from 'next/image';
import Link from 'next/link';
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

  return (
    <Link
      className="product-card reveal"
      data-delay={delay ?? undefined}
      style={delay ? ({ ['--stagger' as string]: delay } as React.CSSProperties) : undefined}
      href={'/product/' + product.id}
    >
      <div className="product-img">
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
