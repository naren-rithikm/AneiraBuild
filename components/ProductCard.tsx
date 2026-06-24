'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useWishlist } from './StoreProvider';
import { inr } from '@/lib/products';
import type { FEProduct } from '@/lib/catalog-types';

// Responsive sizes for cards rendered inside a 4-col grid on desktop /
// 2-col on tablet / 1-col on mobile. Used by next/image to pick the right
// srcset entry.
// Audit fix — was 33vw on desktop which over-fetched ~2.3× the actual
// card width (cards render ~270px wide in the 4-col grid; 33vw on a
// 1920px screen is ~633px). Cut to 25vw so the served image matches
// what the user actually sees + saves a meaningful chunk of bandwidth
// on the shop page.
const CARD_SIZES =
  '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw';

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
  // Audit S6 — subscribe only to wishlist. Skips re-render on cart /
  // drawer / toast / cartBump mutations (which used to thrash 12+
  // cards on every cart change).
  const { isWished, toggleWishlist } = useWishlist();
  const fav = isWished(product.id);
  // Discount: Shopify compare-at ("MRP") above the selling price → strike the
  // original and show the savings. Only when strictly higher (guarded in the
  // adapter too).
  const onSale =
    product.compareAtPrice != null && product.compareAtPrice > product.price;
  // Sold out when no variant is available. Single-variant stub products
  // default to available: true, so this only triggers on real OOS.
  const allOos = product.variants.length > 0 && product.variants.every((v) => !v.available);

  // Audit A7 — was a <button> nested inside <Link> (interactive-in-
  // interactive). Invalid HTML; behaviour was assistive-tech-defined,
  // and Firefox in particular gave the wishlist button unpredictable
  // tab handling. Now: <Link> wraps only the navigation surface; the
  // wishlist button is a sibling positioned over the card via the
  // wrapper. Visual behaviour (top-right pill, hover reveal, active
  // state) is identical — the difference is purely structural.
  return (
    <div
      className={'product-card-wrap reveal' + (allOos ? ' product-card--oos' : '')}
      data-delay={delay ?? undefined}
      style={delay ? ({ ['--stagger' as string]: delay } as React.CSSProperties) : undefined}
    >
      <Link
        className="product-card"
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
            <span
              className="product-badge"
              // Audit A10 — aria-label on a non-interactive span is
              // inconsistently announced. role=img makes the label
              // part of the accessible name across SR.
              role="img"
              aria-label="Bestseller"
              title="Bestseller"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27Z" />
              </svg>
            </span>
          )}
          {product.images[0] ? (
            <Image
              className="product-img-a"
              src={product.images[0]}
              alt={product.name}
              fill
              sizes={CARD_SIZES}
              priority={priority}
            />
          ) : (
            // Product with no image yet — render a quiet placeholder rather
            // than an <Image> with an empty src (which warns + shows broken).
            <div className="product-img-placeholder" aria-hidden="true" />
          )}
          {product.images[1] && (
            <Image
              className="product-img-b"
              src={product.images[1]}
              alt=""
              fill
              sizes={CARD_SIZES}
            />
          )}
        </div>
        <div className="product-collection">{product.collection}</div>
        <div className="product-meta">
          <div className="product-name">{product.name}</div>
          {onSale ? (
            <div className="product-price product-price--sale">
              <span className="product-price-was">{inr(product.compareAtPrice!)}</span>
              <span className="product-price-now">{inr(product.price)}</span>
            </div>
          ) : (
            <div className="product-price">{inr(product.price)}</div>
          )}
        </div>
      </Link>
      <button
        type="button"
        className={'product-wishlist' + (fav ? ' active' : '')}
        onClick={() =>
          toggleWishlist(product.id, {
            name: product.name,
            collection: product.collection,
            image: product.images[0] ?? '',
            price: product.price,
            variantId: product.defaultVariantId,
          })
        }
        aria-label={fav ? 'Remove from wishlist' : 'Add to wishlist'}
        aria-pressed={fav}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M8 14s-6-4-6-8.5A3.5 3.5 0 0 1 8 3a3.5 3.5 0 0 1 6 2.5C14 10 8 14 8 14Z"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        </svg>
      </button>
    </div>
  );
}
