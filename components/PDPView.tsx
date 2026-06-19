'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import ProductCard from './ProductCard';
import PincodeCheck from './PincodeCheck';
import HoverZoomStage from './HoverZoomStage';
import SizeGuideModal from './SizeGuideModal';
import { useStore } from './StoreProvider';
import { inr } from '@/lib/products';
import type { FEProduct } from '@/lib/catalog-types';
import { track } from '@/lib/analytics/track';

const HEART = (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
    <path
      d="M9 16s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 16 6c0 5.5-7 10-7 10Z"
      stroke="currentColor"
      strokeWidth="1.4"
    />
  </svg>
);

const CHEVRON = (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M6 3l5 5-5 5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export default function PDPView({
  product,
  related = [],
  descriptionHtml = '',
  pdpMidBanner = null,
  priceBreakup = null
}: {
  product: FEProduct;
  related?: FEProduct[];
  /** Sanitized Shopify description HTML. Server-sanitized in the page so this
   * client component can render it directly. Falls back to plain text. */
  descriptionHtml?: string;
  /** Server-rendered banner injected between the accordion and the
   * related-products belt. Passed from app/product/[id]/page.tsx. */
  pdpMidBanner?: React.ReactNode;
  /** Server-computed daily-rate-driven price breakup. Renders the GRT-style
   * table below the price block. null when metafields are missing or the
   * metaobject entry isn't set. */
  priceBreakup?: React.ReactNode;
}) {
  const router = useRouter();
  const { addToCart, toggleWishlist, isWished, checkoutUrl, showToast } = useStore();
  // Ref mirror so the buyNow async loop reads the LIVE value, not the
  // closure-captured value from when the click fired. Without this the
  // loop spins on a stale `null`, falls through to the dev-toast even
  // when Shopify has produced a real checkoutUrl. See audit B2.
  const checkoutUrlRef = useRef(checkoutUrl);
  useEffect(() => {
    checkoutUrlRef.current = checkoutUrl;
  }, [checkoutUrl]);
  const [selectedSize, setSelectedSize] = useState<string | undefined>(
    product.sizes?.[0]
  );
  // Per-option selections (e.g. { Size: '7', Metal: 'Yellow Gold', Karat: '18' }).
  // Initialized from the default variant's selectedOptions so the first
  // render already matches a real variant.
  const [optionSelections, setOptionSelections] = useState<Record<string, string>>(
    () => {
      const defaultVariant = product.variants.find(
        (v) => v.id === product.defaultVariantId
      );
      const init: Record<string, string> = {};
      (defaultVariant?.selectedOptions ?? []).forEach((o) => {
        init[o.name] = o.value;
      });
      // Fall back: if the default variant didn't carry selectedOptions, pick
      // the first value of each declared product option so all pickers have
      // an active state on mount.
      (product.options ?? []).forEach((opt) => {
        if (init[opt.name] == null && opt.values[0] != null) {
          init[opt.name] = opt.values[0];
        }
      });
      return init;
    }
  );
  const [qty, setQty] = useState(1);
  const [activeImg, setActiveImg] = useState(0);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [bestsellerOpen, setBestsellerOpen] = useState(false);
  const [accordion, setAccordion] = useState<Record<string, boolean>>({
    shipping: false
  });
  const [isAdding, startAddTransition] = useTransition();
  const [isBuying, startBuyTransition] = useTransition();

  // Stage K — PostHog view_product event. Fires once per mount. No-op without
  // consent + PostHog config. The dep on product.id (not the whole object)
  // avoids retriggering when the parent re-renders with a structurally-new
  // but logically-identical product.
  useEffect(() => {
    track('view_product', { handle: product.id, name: product.name });
  }, [product.id, product.name]);

  const fav = isWished(product.id);
  const imgCount = product.images.length;
  const busy = isAdding || isBuying;

  // Resolve the matching variant whenever option selections change. Falls
  // back to the default variant when no exact match exists (e.g. stub
  // products that never had selectedOptions populated).
  const hasOptions = (product.options ?? []).length > 0;
  const selectedVariant = hasOptions
    ? product.variants.find((v) => {
        const opts = v.selectedOptions ?? [];
        if (opts.length === 0) return false;
        return opts.every((opt) => optionSelections[opt.name] === opt.value);
      })
    : undefined;
  const selectedVariantId = selectedVariant?.id ?? product.defaultVariantId;
  const soldOut = selectedVariant ? selectedVariant.available === false : false;
  // Live price for the selected variant. Falls back to product.price
  // when the variant has no per-variant price override (single-price
  // products + the static seed catalog). See audit B5: bait-and-switch
  // at checkout otherwise.
  const displayPrice =
    typeof selectedVariant?.price === 'number' && selectedVariant.price > 0
      ? selectedVariant.price
      : product.price;

  const stepImg = (dir: number) =>
    setActiveImg((i) => (i + dir + imgCount) % imgCount);

  const handleAddToCart = () => {
    startAddTransition(() => {
      addToCart(product.id, qty, selectedSize, selectedVariantId);
    });
  };

  // Buy Now waits for the Shopify cart sync to populate `checkoutUrl`
  // before redirecting. The loop reads `checkoutUrlRef.current` (NOT the
  // destructured `checkoutUrl`) so the live value updated by the
  // useEffect above reaches the running async function. Reading
  // `checkoutUrl` directly here captures the render-time value at click
  // and never sees the update — the loop spins, the 600ms times out,
  // the fallback dev toast appears even in prod. Fixed via ref.
  const buyNow = () => {
    startBuyTransition(async () => {
      addToCart(product.id, qty, selectedSize, selectedVariantId);
      // Give the StoreProvider's optimistic sync a tick to complete and
      // re-render with the fresh checkoutUrl. The 600 ms cap matches the
      // typical Shopify cart create + cartLinesAdd round-trip.
      const start = Date.now();
      while (!checkoutUrlRef.current && Date.now() - start < 600) {
        await new Promise((r) => setTimeout(r, 50));
      }
      const url = checkoutUrlRef.current;
      if (url) {
        window.location.href = url;
        return;
      }
      showToast(
        'Cart updated. Checkout will open once your Shopify store is live.'
      );
    });
  };

  return (
    <div id="view-pdp" className="view">
      <button
        className="back-link"
        onClick={() => router.push('/shop/' + product.collectionKey)}
        aria-label="Back"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <path
            d="M9 2 4 7l5 5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>Back</span>
      </button>
      <section className="pdp">
        <nav className="breadcrumb">
          <Link href="/">Home</Link>
          <span className="sep">/</span>
          <Link href="/shop">Collections</Link>
          <span className="sep">/</span>
          <Link href={'/shop/' + product.collectionKey}>{product.collection}</Link>
          <span className="sep">/</span>
          <span className="current">{product.name}</span>
        </nav>

        <div className="pdp-grid">
          {/* ── Gallery: carousel stage + thumbnail rail ── */}
          <div className="pdp-gallery2">
            <div className="pdp-stage">
              <HoverZoomStage
                src={product.images[activeImg]!}
                alt={`${product.name} — view ${activeImg + 1}`}
                priority={activeImg === 0}
                imgKey={activeImg}
              />
              {imgCount > 1 && (
                <>
                  <button
                    className="pdp-nav pdp-nav--prev"
                    onClick={(e) => {
                      e.stopPropagation();
                      stepImg(-1);
                    }}
                    aria-label="Previous image"
                  >
                    <span className="pdp-nav-flip">{CHEVRON}</span>
                  </button>
                  <button
                    className="pdp-nav pdp-nav--next"
                    onClick={(e) => {
                      e.stopPropagation();
                      stepImg(1);
                    }}
                    aria-label="Next image"
                  >
                    {CHEVRON}
                  </button>
                </>
              )}
            </div>
            {imgCount > 1 && (
              <div className="pdp-thumbs" role="tablist" aria-label="Product images">
                {product.images.map((img, i) => (
                  <button
                    key={i}
                    className={'pdp-thumb' + (activeImg === i ? ' active' : '')}
                    onClick={() => setActiveImg(i)}
                    aria-label={`View image ${i + 1}`}
                    aria-selected={activeImg === i}
                    role="tab"
                  >
                    <Image
                      src={img}
                      alt=""
                      width={72}
                      height={72}
                      sizes="72px"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ── Info column ── */}
          <div className="pdp-info">
            {product.bestseller && (
              <button
                type="button"
                className={'pdp-badge' + (bestsellerOpen ? ' show' : '')}
                onClick={() => setBestsellerOpen((o) => !o)}
                aria-label="Bestseller"
                title="Bestseller"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27Z" />
                </svg>
                <span className="pdp-badge-text">Bestseller</span>
              </button>
            )}
            <div className="pdp-collection">{product.collection}</div>
            <h1 className="pdp-name">{product.name}</h1>

            <div className="pdp-pricebox">
              <div className="pdp-pricebox-top">
                <span className="pdp-price">{inr(displayPrice)}</span>
                <span className="pdp-tax">Inclusive of all taxes</span>
              </div>
              <span className="pdp-offer">✦ Crafted to order · BIS hallmarked</span>
            </div>

            {descriptionHtml ? (
              <div
                className="pdp-desc pdp-desc--rich"
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            ) : (
              <p className="pdp-desc">{product.description}</p>
            )}

            <ul className="pdp-spec-list">
              {product.specs.map((s) => (
                <li key={s.label}>
                  <span className="pdp-spec-key">{s.label}:</span>
                  <span className="pdp-spec-val">{s.value}</span>
                </li>
              ))}
            </ul>

            {/* Variant card — metal · size · customise */}
            <div className="pdp-variant-card">
              <div className="pdp-variant-meta">
                <span className="pdp-variant-dot" />
                <span className="pdp-variant-metal">
                  {product.specs.find((s) => /metal/i.test(s.label))?.value ??
                    'Gold'}
                </span>
                {selectedSize && (
                  <>
                    <span className="pdp-variant-sep">|</span>
                    <span className="pdp-variant-size">Size: {selectedSize}</span>
                  </>
                )}
              </div>
              <a
                className="pdp-customize"
                href={`mailto:hello@aneira.co?subject=${encodeURIComponent(
                  'Customise ' + product.name
                )}`}
              >
                Customize
              </a>
            </div>

            {/* Multi-option variant pickers (Shopify-backed products). One
                group per product option (Size, Metal, Karat, …). */}
            {hasOptions &&
              (product.options ?? []).map((opt) => (
                <div key={opt.name} className="pdp-option-group">
                  <div className="pdp-option-label">{opt.name}</div>
                  <div className="pdp-option-values">
                    {opt.values.map((val) => {
                      const pressed = optionSelections[opt.name] === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          className={'pdp-option-pill' + (pressed ? ' active' : '')}
                          aria-pressed={pressed}
                          aria-label={`${opt.name}: ${val}`}
                          onClick={() =>
                            setOptionSelections((s) => ({ ...s, [opt.name]: val }))
                          }
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

            {/* Legacy size picker — only when no product-level options were
                supplied (static seed / stub mode). */}
            {!hasOptions && product.sizes && (
              <div className="pdp-size">
                <div className="pdp-size-label">
                  <span>Size</span>
                  <button
                    type="button"
                    className="remove-link"
                    onClick={() => setSizeGuideOpen(true)}
                  >
                    Size guide
                  </button>
                </div>
                <div className="pdp-size-options" role="group" aria-label="Size">
                  {product.sizes.map((s) => {
                    const pressed = selectedSize === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        className={'pdp-size-opt' + (pressed ? ' active' : '')}
                        aria-pressed={pressed}
                        aria-label={`Size ${s}`}
                        onClick={() => setSelectedSize(s)}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {priceBreakup}

            <section className="pdp-pincode">
              <PincodeCheck orderValueInr={displayPrice} />
            </section>

            {/* Quantity + buy controls */}
            <div className="pdp-buy-row">
              <div className="pdp-qty" aria-label="Quantity">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  disabled={qty <= 1}
                >
                  −
                </button>
                <span className="pdp-qty-val">{qty}</span>
                <button
                  onClick={() => setQty((q) => q + 1)}
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
              <button
                className={'pdp-wishlist-btn' + (fav ? ' active' : '')}
                onClick={() => toggleWishlist(product.id)}
                aria-label={fav ? 'Remove from wishlist' : 'Add to wishlist'}
              >
                {HEART}
              </button>
            </div>

            <div className="pdp-actions">
              <button
                className="btn btn--primary"
                onClick={handleAddToCart}
                disabled={busy || soldOut}
                aria-busy={isAdding}
              >
                {soldOut
                  ? 'Sold out'
                  : isAdding
                    ? 'Adding…'
                    : 'Add to Cart'}
              </button>
              <button
                className="btn btn--secondary"
                onClick={buyNow}
                disabled={busy || soldOut}
                aria-busy={isBuying}
              >
                {soldOut ? 'Sold out' : isBuying ? 'Preparing…' : 'Buy It Now'}{' '}
                {!soldOut && !isBuying && <span className="arrow">→</span>}
              </button>
            </div>

            <a
              className="pdp-enquire"
              href={`mailto:hello@aneira.co?subject=Enquiry%20about%20${encodeURIComponent(
                product.name
              )}`}
            >
              Enquire about this piece →
            </a>

            <div className="accordion">
              <div
                className={'accordion-item' + (accordion.shipping ? ' open' : '')}
              >
                <button
                  className="accordion-trigger"
                  onClick={() =>
                    setAccordion((a) => ({ ...a, shipping: !a.shipping }))
                  }
                >
                  Shipping &amp; Care
                  <span className="plus" />
                </button>
                <div className="accordion-content">
                  <div className="accordion-inner">
                    <div className="trust-line">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path
                          d="M8 1 2 4v4c0 4 2.5 6.5 6 7.5 3.5-1 6-3.5 6-7.5V4L8 1Z"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                      </svg>
                      <span>
                        BIS hallmarked. All certifications shipped with the piece.
                      </span>
                    </div>
                    <div className="trust-line">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <rect
                          x="1"
                          y="4"
                          width="10"
                          height="7"
                          rx="0.5"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                        <path
                          d="M11 6h2.5L15 8v3h-4"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                      </svg>
                      <span>
                        Free insured shipping across India. International from
                        ₹2,500.
                      </span>
                    </div>
                    <div className="trust-line">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path
                          d="M2 8a6 6 0 1 1 12 0 6 6 0 0 1-12 0Z"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                        <path
                          d="M8 5v3l2 2"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                      </svg>
                      <span>15-day exchange policy.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Jewellery care ── at the bottom of the product details ── */}
            <div className="pdp-care">
              <div className="pdp-care-head">
                <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M9 2.5C7.5 1 4 1 2.5 4 1 7 4.5 11 9 15.5 13.5 11 17 7 15.5 4 14 1 10.5 1 9 2.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                </svg>
                <h3>Jewellery Care</h3>
              </div>
              <ul className="pdp-care-list">
                <li>Store each piece separately in a soft pouch or lined box to avoid scratches.</li>
                <li>Put your jewellery on last and take it off first — keep it away from perfume, lotion and hairspray.</li>
                <li>Remove before bathing, swimming, sleeping or exercise.</li>
                <li>Wipe gently with a soft, dry cloth after every wear.</li>
                <li>For gold &amp; diamonds, clean occasionally with mild soapy water and a soft brush, then pat dry.</li>
                <li>Avoid harsh chemicals, ultrasonic cleaners and abrasive surfaces — especially on pearls and soft stones.</li>
              </ul>
            </div>
          </div>
        </div>

        {pdpMidBanner}

        {related.length > 0 && (
          <div className="related">
            <h3>
              You may also <em>like</em>
            </h3>
            <div className="related-grid products-grid">
              {related.map((p, i) => (
                <ProductCard key={p.id} product={p} delay={i + 1} />
              ))}
            </div>
          </div>
        )}
      </section>

      <SizeGuideModal open={sizeGuideOpen} onClose={() => setSizeGuideOpen(false)} />
    </div>
  );
}
