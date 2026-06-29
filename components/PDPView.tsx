'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import ProductCard from './ProductCard';
import HoverZoomStage from './HoverZoomStage';
import SizeGuideModal from './SizeGuideModal';
import TrustBadges from './TrustBadges';
import PincodeCheck from './PincodeCheck';
import { useStore } from './StoreProvider';
import { recordView } from '@/lib/recently-viewed';
import { setBuyNow } from '@/lib/buy-now';
import { inr } from '@/lib/products';
import type { FEProduct } from '@/lib/catalog-types';
import type { JewelleryBreakup } from '@/lib/jewellery-price';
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

/**
 * Normalise a metal label to "<karat>K <Metal>" reading order, e.g.
 *   "Gold 18K" → "18K Gold"   "gold_22" → "22K Gold"   "Silver" → "Silver"
 * Leaves operator-authored spec values (e.g. "18kt Gold", "Platinum 950")
 * untouched — those are already in display form.
 */
function formatMetalLabel(raw: string): string {
  const s = raw.trim();
  let m = /^gold[\s_-]+(\d+)\s*k?$/i.exec(s); // "Gold 18K" | "gold_18"
  if (m) return `${m[1]}K Gold`;
  m = /^(\d+)\s*k(?:t)?\s+gold$/i.exec(s); // already "18K Gold" / "18kt Gold"
  if (m) return s;
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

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
  goesWellWith = [],
  descriptionHtml = '',
  pdpMidBanner = null,
  priceBreakup = null
}: {
  product: FEProduct;
  related?: FEProduct[];
  /** Operator-curated "goes well with" pieces — rendered under the gallery. */
  goesWellWith?: FEProduct[];
  /** Sanitized Shopify description HTML. Server-sanitized in the page so this
   * client component can render it directly. Falls back to plain text. */
  descriptionHtml?: string;
  /** Server-rendered banner injected between the product details and the
   * related-products belt. Passed from app/product/[id]/page.tsx. */
  pdpMidBanner?: React.ReactNode;
  /** Live gold-rate price breakup (gold + making + stone + GST). When present,
   * the computed total replaces the static Shopify price and an expandable
   * breakdown renders below it. null when the product has no pricing
   * metafields or the rate metaobject isn't set. */
  priceBreakup?: JewelleryBreakup | null;
}) {
  const router = useRouter();
  const { addToCart, toggleWishlist, isWished, signedIn, goToLogin, checkoutUrl, showToast } =
    useStore();
  const [selectedSize, setSelectedSize] = useState<string | undefined>(
    product.sizes?.[0] ??
      (product.sizeInches?.[0] != null ? String(product.sizeInches[0]) : undefined)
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
  const [breakupOpen, setBreakupOpen] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [isAdding, startAddTransition] = useTransition();
  const [isBuying, startBuyTransition] = useTransition();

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
  const soldOut =
    product.availableForSale === false ||
    (selectedVariant ? selectedVariant.available === false : false);
  // Live price for the selected variant. Falls back to product.price
  // when the variant has no per-variant price override (single-price
  // products + the static seed catalog). See audit B5: bait-and-switch
  // at checkout otherwise.
  const displayPrice =
    typeof selectedVariant?.price === 'number' && selectedVariant.price > 0
      ? selectedVariant.price
      : product.price;

  // When the product carries jewellery pricing metafields, the live gold-rate
  // total is the price we show; otherwise fall back to the Shopify price.
  const effectivePrice = priceBreakup ? priceBreakup.total : displayPrice;

  // Discount — two sources, in priority order:
  //  1. Live jewellery breakup with a gold/making discount → strike the full
  //     pre-discount total (`mrpTotal`) against the discounted `total`.
  //  2. Otherwise Shopify's compare-at ("MRP") for the selected variant
  //     (falling back to the product-level value).
  const compareAt = priceBreakup
    ? priceBreakup.mrpTotal > priceBreakup.total
      ? priceBreakup.mrpTotal
      : undefined
    : selectedVariant?.compareAtPrice ?? product.compareAtPrice;
  const onSale = compareAt != null && compareAt > effectivePrice;

  // Stage K — PostHog view event + record this view for the homepage "Recently
  // Viewed" grid. Stores the DISPLAYED price (computed gold-rate total), not
  // the raw Shopify variant price — which is ₹0 for metafield-priced pieces.
  useEffect(() => {
    track('view_product', { handle: product.id, name: product.name });
    recordView({
      id: product.id,
      name: product.name,
      collection: product.collection,
      collectionKey: product.collectionKey,
      price: effectivePrice,
      compareAtPrice: onSale ? compareAt : undefined,
      images: product.images.slice(0, 2),
      defaultVariantId: product.defaultVariantId,
    });
  }, [
    product.id,
    product.name,
    product.collection,
    product.collectionKey,
    product.images,
    product.defaultVariantId,
    effectivePrice,
    compareAt,
    onSale,
  ]);

  // Metal — e.g. "18K Gold". Prefer the operator's "Metal" spec, else the live
  // breakup's material label, else the pricing metafield's metal type.
  const metalLabel = (() => {
    const spec = product.specs.find((s) => /^metal$/i.test(s.label.trim()));
    if (spec?.value.trim()) return formatMetalLabel(spec.value);
    if (priceBreakup) return formatMetalLabel(priceBreakup.metalLabel);
    if (product.pricing?.metalType) return formatMetalLabel(product.pricing.metalType);
    return null;
  })();

  // Weight — e.g. "4.2 g". Prefer a weight spec, else the breakup's metal
  // weight + unit (g for metals, ct for diamonds).
  const weightLabel = (() => {
    const spec = product.specs.find((s) =>
      /(gross\s*weight|net\s*weight|metal\s*weight|^weight$)/i.test(s.label.trim())
    );
    if (spec?.value.trim()) return spec.value.trim();
    if (priceBreakup && priceBreakup.metalWeight > 0)
      return `${priceBreakup.metalWeight} ${priceBreakup.unit}`;
    return null;
  })();

  // Size dropdown options. Priority: a Shopify variant "Size" option, else the
  // `size_in_inches` list (each shown as inches + mm, 1 in = 25.4 mm), else a
  // plain `sizes`/variant-title list. null when the product has no sizes.
  const sizeVariantOption = (product.options ?? []).find((o) =>
    /size|length/i.test(o.name)
  );
  const sizeSelect: {
    variantName?: string;
    options: { value: string; label: string }[];
  } | null = sizeVariantOption
    ? {
        variantName: sizeVariantOption.name,
        options: sizeVariantOption.values.map((v) => ({ value: v, label: v })),
      }
    : product.sizeInches && product.sizeInches.length > 0
      ? {
          options: product.sizeInches.map((n) => ({
            value: String(n),
            label: `${n}" (${Math.round(n * 25.4)} mm)`,
          })),
        }
      : product.sizes && product.sizes.length > 0
        ? { options: product.sizes.map((s) => ({ value: s, label: s })) }
        : null;
  const sizeValue = sizeSelect
    ? sizeSelect.variantName
      ? optionSelections[sizeSelect.variantName] ?? sizeSelect.options[0]?.value
      : selectedSize ?? sizeSelect.options[0]?.value
    : undefined;
  const onSizeChange = (value: string) => {
    if (sizeSelect?.variantName) {
      setOptionSelections((s) => ({ ...s, [sizeSelect.variantName as string]: value }));
    } else {
      setSelectedSize(value);
    }
  };

  // The Metal/Weight rows surface these two specs, so drop them from the full
  // spec list to avoid repetition.
  const detailSpecs = product.specs.filter(
    (s) =>
      !/^metal$/i.test(s.label.trim()) &&
      !/(gross\s*weight|net\s*weight|metal\s*weight|^weight$)/i.test(s.label.trim())
  );

  const stepImg = (dir: number) =>
    setActiveImg((i) => (i + dir + imgCount) % imgCount);

  // Display payload so the store renders this Shopify product without the
  // static seed (which only knows the demo pieces). Mirrors the price/variant
  // actually shown + selected on the PDP.
  const display = {
    name: product.name,
    collection: product.collection,
    image: product.images[0] ?? '',
    price: effectivePrice,
    variantId: selectedVariantId,
  };

  const handleAddToCart = () => {
    startAddTransition(() => {
      addToCart(product.id, qty, selectedSize, selectedVariantId, display);
    });
  };

  // Ref-mirror of the live checkoutUrl so the async buyNow polling
  // loop reads the freshest value (closure capture would freeze it
  // to the click-time value of null).
  const checkoutUrlRef = useRef(checkoutUrl);
  useEffect(() => {
    checkoutUrlRef.current = checkoutUrl;
  }, [checkoutUrl]);

  // Buy It Now — adds the selected variant to the Shopify cart, then
  // redirects to the cart's Shopify-hosted checkout URL.
  //
  // Audit fix — was `router.push('/checkout?mode=buynow')` which
  // routed the customer to our custom Cashfree checkout. That path
  // takes payment but NEVER creates a Shopify order (no bridge); the
  // customer paid real money and we had no record (no invoice, no
  // shipment, no /account/orders entry). Until that bridge is built
  // (see docs/CASHFREE-CHECKOUT-GAP.md), Buy Now uses Shopify's
  // hosted checkout — same path as the cart drawer. `orders/paid`
  // fires from Shopify, our invoice + Shiprocket orchestrators
  // pick it up automatically.
  const buyNow = () => {
    // Guests must sign in before checking out.
    if (signedIn === false) {
      goToLogin();
      return;
    }
    // Park the display payload for the legacy /checkout?mode=buynow
    // entry that some bookmarked links may still hit. Harmless if
    // never read.
    setBuyNow({
      id: product.id,
      name: product.name,
      image: product.images[0] ?? '',
      price: effectivePrice,
      qty,
      size: selectedSize,
      variantId: selectedVariantId,
    });

    startBuyTransition(async () => {
      addToCart(product.id, qty, selectedSize, selectedVariantId, display);

      // Poll briefly for the Shopify cart sync to populate
      // checkoutUrl. 600 ms covers a typical cartCreate +
      // cartLinesAdd round-trip on Indian mobile.
      const start = Date.now();
      while (!checkoutUrlRef.current && Date.now() - start < 1500) {
        await new Promise((r) => setTimeout(r, 60));
      }

      const url = checkoutUrlRef.current;
      if (url) {
        window.location.href = url;
        return;
      }
      // Stub env (no Shopify creds) or sync failure → soft toast.
      showToast(
        'Checkout is not available yet. Please try again in a moment.',
        'error',
      );
    });
  };

  // "Goes well with" block — rendered in two places with a visibility class:
  // under the gallery on desktop, and inline (after the price breakdown) on
  // mobile, per the requested responsive ordering.
  const renderGoesWell = (extraClass: string) =>
    goesWellWith.length > 0 ? (
      <div className={'pdp-goeswell ' + extraClass}>
        <h3 className="pdp-goeswell-title">Pairs well with</h3>
        <div className="pdp-goeswell-list">
          {goesWellWith.map((g) => (
            <Link
              key={g.id}
              href={'/product/' + g.id}
              className="pdp-goeswell-card"
            >
              <div className="pdp-goeswell-imgwrap">
                {g.images[0] ? (
                  <Image
                    className="pdp-goeswell-img"
                    src={g.images[0]}
                    alt={g.name}
                    fill
                    sizes="(max-width: 640px) 45vw, 200px"
                  />
                ) : (
                  <span className="pdp-goeswell-noimg" aria-hidden="true">
                    Aneira
                  </span>
                )}
              </div>
              <span className="pdp-goeswell-name">{g.name}</span>
              {g.price > 0 && (
                <span className="pdp-goeswell-price">{inr(g.price)}</span>
              )}
            </Link>
          ))}
        </div>
      </div>
    ) : null;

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
              // Audit A9 — was role=tablist + role=tab + aria-selected.
              // Implementing the full WAI-ARIA tablist pattern needs
              // arrow-key roving tabindex + role=tabpanel siblings; the
              // shortcut version we had announces "selected" without
              // delivering the keyboard contract SR users then expect.
              // Strip the tab roles entirely — these are buttons that
              // change the main image; aria-pressed conveys the active
              // state under the well-supported toggle-button pattern.
              <div className="pdp-thumbs" aria-label="Product image thumbnails">
                {product.images.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    className={'pdp-thumb' + (activeImg === i ? ' active' : '')}
                    onClick={() => setActiveImg(i)}
                    aria-label={`View image ${i + 1}`}
                    aria-pressed={activeImg === i}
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
            {/* Desktop: under the gallery image. Hidden on mobile (shown
                inline after the price breakdown instead). */}
            {renderGoesWell('pdp-goeswell--desktop')}
          </div>

          {/* ── Info column ── */}
          <div className="pdp-info">
            {product.bestseller && (
              <span className="pdp-badge" aria-label="Bestseller" title="Bestseller">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27Z" />
                </svg>
              </span>
            )}
            <div className="pdp-collection">
              {product.jewelleryType
                ? product.jewelleryType.charAt(0).toUpperCase() +
                  product.jewelleryType.slice(1)
                : product.collection}
            </div>
            <h1 className="pdp-name">{product.name}</h1>
            {product.productId && (
              <div className="pdp-product-id">Product ID: {product.productId}</div>
            )}
            {typeof product.quantityAvailable === 'number' &&
              product.quantityAvailable > 0 && (
                <div className="pdp-stock">
                  {product.quantityAvailable} in stock
                </div>
              )}

            <div className="pdp-pricebox">
              <div className="pdp-pricebox-top">
                {onSale && (
                  <span className="pdp-price-was">{inr(compareAt!)}</span>
                )}
                <span className="pdp-price">{inr(effectivePrice)}</span>
                {product.availableForSale === false ? (
                  <span className="pdp-oos">Out of stock</span>
                ) : (
                  <span className="pdp-tax">Inclusive of all taxes</span>
                )}
              </div>
              <span className="pdp-offer">✦ Crafted to order · BIS hallmarked</span>
            </div>

            {/* Colour / Metal / Weight / Size as a 2×2 grid (in that order). */}
            {(product.color ||
              metalLabel ||
              weightLabel ||
              sizeSelect ||
              product.diamondColor ||
              product.diamondClarity) && (
              <div className="pdp-attrs">
                {product.color && (
                  <div className="pdp-color-row pdp-attr">
                    <span className="pdp-color-eyebrow">Colour</span>
                    <span className="pdp-attr-val">
                      {product.color.hex && (
                        <span
                          className="pdp-color-dot"
                          style={{ background: product.color.hex }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="pdp-color-name">{product.color.name}</span>
                    </span>
                  </div>
                )}

                {metalLabel && (
                  <div className="pdp-metal-row pdp-attr">
                    <span className="pdp-metal-eyebrow">Metal</span>
                    <span className="pdp-metal-chip">{metalLabel}</span>
                  </div>
                )}

                {weightLabel && (
                  <div className="pdp-metal-row pdp-attr">
                    <span className="pdp-metal-eyebrow">Weight</span>
                    <span className="pdp-metal-chip pdp-metal-chip--plain">{weightLabel}</span>
                  </div>
                )}

                {sizeSelect && (
                  <div className="pdp-metal-row pdp-attr">
                    <span className="pdp-metal-eyebrow">
                      Size
                      <button
                        type="button"
                        className="pdp-size-guide-link"
                        onClick={() => setSizeGuideOpen(true)}
                      >
                        Size guide
                      </button>
                    </span>
                    <select
                      className="pdp-size-select"
                      aria-label="Size"
                      value={sizeValue}
                      onChange={(e) => onSizeChange(e.target.value)}
                    >
                      {sizeSelect.options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {product.diamondColor && (
                  <div className="pdp-metal-row pdp-attr">
                    <span className="pdp-metal-eyebrow">Diamond Colour</span>
                    <span className="pdp-metal-chip pdp-metal-chip--plain">
                      {product.diamondColor}
                    </span>
                  </div>
                )}

                {product.diamondClarity && (
                  <div className="pdp-metal-row pdp-attr">
                    <span className="pdp-metal-eyebrow">Diamond Clarity</span>
                    <span className="pdp-metal-chip pdp-metal-chip--plain">
                      {product.diamondClarity}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Delivery estimate by pincode (Shiprocket-backed; shows an
                estimate until the live serviceability API is enabled). */}
            <div className="pdp-pincode">
              <span className="pdp-pincode-eyebrow">Check delivery</span>
              <PincodeCheck orderValueInr={effectivePrice} />
            </div>

            {(descriptionHtml || product.description) && (
              <section className="pdp-section">
                {/* Audit A8 — was h3 directly under the product-name h1.
                    Skipped h2 fails WCAG 2.4.1 (Headings & Labels).
                    Description is the first section under the name; it
                    is the h2. Subsequent sections (Jewellery Care,
                    Specifications, Atelier Care) stay at h3. */}
                <h2 className="pdp-section-title">Description</h2>
                {descriptionHtml ? (
                  <div
                    className="pdp-desc pdp-desc--rich"
                    dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                  />
                ) : (
                  <p className="pdp-desc">{product.description}</p>
                )}
              </section>
            )}

            {/* Non-size variant pickers (Metal, Karat, …) as pills. The Size
                selector lives in the attributes grid above. */}
            {hasOptions &&
              (product.options ?? [])
                .filter((opt) => !/size|length/i.test(opt.name))
                .map((opt) => (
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
                onClick={() => toggleWishlist(product.id, display)}
                aria-label={fav ? 'Remove from wishlist' : 'Add to wishlist'}
              >
                {HEART}
              </button>
            </div>

            {/* Audit fix — three button states:
                  - signedIn === null  (auth resolving): disabled, no
                    label change. Prevents the race where a guest taps
                    during the ~50-200ms /api/me window + bypasses the
                    login gate.
                  - signedIn === false (guest):           enabled, the
                    button label flips to "Sign in to …" so the user
                    sees the gate explicitly + the onClick goes through
                    goToLogin() via existing handleAddToCart / buyNow.
                  - signedIn === true  (customer):       enabled with
                    normal labels + behaviour.
                Server actions still enforce auth (defence-in-depth). */}
            <div className="pdp-actions">
              <button
                className="btn btn--primary"
                onClick={handleAddToCart}
                disabled={busy || soldOut || signedIn === null}
                aria-busy={isAdding}
              >
                {soldOut
                  ? 'Sold out'
                  : signedIn === null
                    ? 'Add to Cart'
                    : signedIn === false
                      ? 'Sign in to Add'
                      : isAdding
                        ? 'Adding…'
                        : 'Add to Cart'}
              </button>
              <button
                className="btn btn--secondary"
                onClick={buyNow}
                disabled={busy || soldOut || signedIn === null}
              >
                {soldOut
                  ? 'Sold out'
                  : signedIn === null
                    ? 'Buy It Now'
                    : signedIn === false
                      ? 'Sign in to Buy'
                      : 'Buy It Now'}{' '}
                {!soldOut && signedIn === true && <span className="arrow">→</span>}
              </button>
            </div>

            {/* ── Price breakdown (collapsible) — above the assurance strip ── */}
            {priceBreakup && (
              <div className="pdp-disclosure">
                <button
                  type="button"
                  className="pdp-disclosure-trigger"
                  aria-expanded={breakupOpen}
                  onClick={() => setBreakupOpen((o) => !o)}
                >
                  <span>Price breakdown</span>
                  <span
                    className={'pdp-disclosure-chevron' + (breakupOpen ? ' open' : '')}
                    aria-hidden="true"
                  >
                    {CHEVRON}
                  </span>
                </button>
                {breakupOpen && (
                  <div className="pdp-breakup pdp-breakup--open">
                    <ul className="pdp-breakup-rows">
                      <li>
                        <span>
                          {priceBreakup.metalLabel} ({priceBreakup.metalWeight}{' '}
                          {priceBreakup.unit} × {inr(priceBreakup.metalRate)}/
                          {priceBreakup.unit})
                        </span>
                        <span>{inr(priceBreakup.metalValue)}</span>
                      </li>
                      {priceBreakup.goldDiscount > 0 && (
                        <li className="pdp-breakup-discount">
                          <span>Material discount</span>
                          <span>−{inr(priceBreakup.goldDiscount)}</span>
                        </li>
                      )}
                      {priceBreakup.makingGross > 0 && (
                        <li>
                          <span>Making charge</span>
                          <span>{inr(priceBreakup.makingGross)}</span>
                        </li>
                      )}
                      {priceBreakup.makingDiscount > 0 && (
                        <li className="pdp-breakup-discount">
                          <span>Making discount</span>
                          <span>−{inr(priceBreakup.makingDiscount)}</span>
                        </li>
                      )}
                      {priceBreakup.stone > 0 && (
                        <li>
                          <span>
                            {priceBreakup.stoneLabel}
                            {priceBreakup.stoneWeight > 0 &&
                              ` (${priceBreakup.stoneWeight} ct)`}
                          </span>
                          <span>{inr(priceBreakup.stone)}</span>
                        </li>
                      )}
                      <li className="pdp-breakup-sub">
                        <span>Subtotal</span>
                        <span>{inr(priceBreakup.subtotal)}</span>
                      </li>
                      <li>
                        <span>GST ({Math.round(priceBreakup.gstRate * 100)}%)</span>
                        <span>{inr(priceBreakup.gst)}</span>
                      </li>
                      <li className="pdp-breakup-total">
                        <span>Total</span>
                        <span>{inr(priceBreakup.total)}</span>
                      </li>
                    </ul>
                    <p className="pdp-breakup-note">
                      Rates update daily with the market. Final price is confirmed
                      at checkout.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ── Specifications (collapsible) ── */}
            {detailSpecs.length > 0 && (
              <div className="pdp-disclosure">
                <button
                  type="button"
                  className="pdp-disclosure-trigger"
                  aria-expanded={specsOpen}
                  onClick={() => setSpecsOpen((o) => !o)}
                >
                  <span>Specifications</span>
                  <span
                    className={'pdp-disclosure-chevron' + (specsOpen ? ' open' : '')}
                    aria-hidden="true"
                  >
                    {CHEVRON}
                  </span>
                </button>
                {specsOpen && (
                  <ul className="pdp-spec-list">
                    {detailSpecs.map((s) => (
                      <li key={s.label}>
                        <span className="pdp-spec-key">{s.label}:</span>
                        <span className="pdp-spec-val">{s.value}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Mobile only: "Goes well with" after the breakdown (on desktop
                it lives under the gallery image instead). */}
            {renderGoesWell('pdp-goeswell--mobile')}

            {/* ── Trust badges / assurance — below the breakdown ── */}
            <TrustBadges className="pdp-trust" />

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
