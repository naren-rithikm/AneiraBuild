'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import ProductCard from './ProductCard';
import { useStore } from './StoreProvider';
import { inr } from '@/lib/products';
import { deriveBreakup } from '@/lib/price-breakup';
import type { FEProduct } from '@/lib/catalog-types';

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
  pdpMidBanner = null
}: {
  product: FEProduct;
  related?: FEProduct[];
  /** Server-rendered banner injected between the accordion and the
   * related-products belt. Passed from app/product/[id]/page.tsx. */
  pdpMidBanner?: React.ReactNode;
}) {
  const router = useRouter();
  const { addToCart, toggleWishlist, isWished, checkoutUrl, showToast } = useStore();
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
  const [showBreakup, setShowBreakup] = useState(false);
  const [accordion, setAccordion] = useState<Record<string, boolean>>({
    shipping: false
  });
  const [isAdding, startAddTransition] = useTransition();
  const [isBuying, startBuyTransition] = useTransition();

  const fav = isWished(product.id);
  const breakup = deriveBreakup(product);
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

  const stepImg = (dir: number) =>
    setActiveImg((i) => (i + dir + imgCount) % imgCount);

  const handleAddToCart = () => {
    startAddTransition(() => {
      addToCart(product.id, qty, selectedSize, selectedVariantId);
    });
  };

  // Buy Now waits for the Shopify cart sync to populate `checkoutUrl`
  // before redirecting. Without the wait, the click races the sync and
  // either redirects to null or to a stale URL from the previous mutation.
  const buyNow = () => {
    startBuyTransition(async () => {
      addToCart(product.id, qty, selectedSize, selectedVariantId);
      // Give the StoreProvider's optimistic sync a tick to complete and
      // re-render with the fresh checkoutUrl. The 600 ms cap matches the
      // typical Shopify cart create + cartLinesAdd round-trip.
      const start = Date.now();
      while (!checkoutUrl && Date.now() - start < 600) {
        await new Promise((r) => setTimeout(r, 50));
      }
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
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
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={activeImg}
                src={product.images[activeImg]}
                alt={`${product.name} — view ${activeImg + 1}`}
                className="pdp-stage-img"
                onClick={() => window.open(product.images[activeImg], '_blank')}
              />
              {imgCount > 1 && (
                <>
                  <button
                    className="pdp-nav pdp-nav--prev"
                    onClick={() => stepImg(-1)}
                    aria-label="Previous image"
                  >
                    <span className="pdp-nav-flip">{CHEVRON}</span>
                  </button>
                  <button
                    className="pdp-nav pdp-nav--next"
                    onClick={() => stepImg(1)}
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
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ── Info column ── */}
          <div className="pdp-info">
            <div className="pdp-collection">{product.collection}</div>
            <h1 className="pdp-name">{product.name}</h1>

            <div className="pdp-pricebox">
              <div className="pdp-pricebox-top">
                <span className="pdp-price">{inr(product.price)}</span>
                <span className="pdp-tax">Inclusive of all taxes</span>
              </div>
              <span className="pdp-offer">✦ Crafted to order · BIS hallmarked</span>
            </div>

            <button
              className="pdp-breakup-trigger"
              onClick={() => setShowBreakup(true)}
            >
              <span>See Price Breakup</span>
              <span className="arrow">→</span>
            </button>

            <p className="pdp-desc">{product.description}</p>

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
                    {opt.values.map((val) => (
                      <button
                        key={val}
                        type="button"
                        className={
                          'pdp-option-pill' +
                          (optionSelections[opt.name] === val ? ' active' : '')
                        }
                        onClick={() =>
                          setOptionSelections((s) => ({ ...s, [opt.name]: val }))
                        }
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

            {/* Legacy size picker — only when no product-level options were
                supplied (static seed / stub mode). */}
            {!hasOptions && product.sizes && (
              <div className="pdp-size">
                <div className="pdp-size-label">
                  <span>Size</span>
                  <a
                    className="remove-link"
                    href="mailto:hello@aneira.co?subject=Size%20guide"
                  >
                    Size guide
                  </a>
                </div>
                <div className="pdp-size-options">
                  {product.sizes.map((s) => (
                    <button
                      key={s}
                      className={
                        'pdp-size-opt' + (selectedSize === s ? ' active' : '')
                      }
                      onClick={() => setSelectedSize(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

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

      {/* ── Price breakup panel ── */}
      <div
        className={'breakup-overlay' + (showBreakup ? ' show' : '')}
        onClick={() => setShowBreakup(false)}
        aria-hidden={!showBreakup}
      />
      <aside
        className={'breakup-panel' + (showBreakup ? ' show' : '')}
        role="dialog"
        aria-modal="true"
        aria-label="Price breakup"
        aria-hidden={!showBreakup}
      >
        <div className="breakup-head">
          <h3>Price Breakup</h3>
          <button
            className="breakup-close"
            onClick={() => setShowBreakup(false)}
            aria-label="Close"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path
                d="M4 4l10 10M14 4 4 14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div className="breakup-body">
          <table className="breakup-table">
            <thead>
              <tr>
                <th>Component</th>
                <th>Weight</th>
                <th className="num">Value</th>
              </tr>
            </thead>
            <tbody>
              {breakup.components.map((c) => (
                <tr key={c.label}>
                  <td>{c.label}</td>
                  <td>{c.weight ?? '—'}</td>
                  <td className="num">{inr(c.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="breakup-rows">
            <div className="breakup-row">
              <span>Making Charges</span>
              <span>{inr(breakup.makingCharges)}</span>
            </div>
            <div className="breakup-row">
              <span>Sub-total</span>
              <span>{inr(breakup.subtotal)}</span>
            </div>
            <div className="breakup-row">
              <span>GST ({Math.round(breakup.gstRate * 100)}%)</span>
              <span>{inr(breakup.gst)}</span>
            </div>
            <div className="breakup-row breakup-row--total">
              <span>Final Value</span>
              <span>{inr(breakup.finalValue)}</span>
            </div>
          </div>

          <p className="breakup-note">
            Weight and prices are subject to minor changes. Final invoice is
            raised against the actual piece.
          </p>
        </div>
      </aside>
    </div>
  );
}
