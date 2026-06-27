'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cartSubtotal, inr, lineKey, useStore, type CartLine } from './StoreProvider';
import { getProduct } from '@/lib/products';

type LineDisplay = {
  name: string;
  collection: string;
  imageUrl: string;
  unitPrice: number;
  lineTotal: number;
  href: string;
  available: boolean;
};

/**
 * Resolve the display payload for a cart line. Prefers Shopify-populated
 * fields (when serverCart is active) and falls back to the seed product
 * lookup when in stub mode.
 */
function lineDisplay(line: CartLine): LineDisplay | null {
  // Server-cart mode: every Shopify field is populated.
  if (line.lineId) {
    return {
      name: line.productTitle ?? line.id,
      collection:
        line.variantTitle && line.variantTitle !== 'Default Title'
          ? line.variantTitle
          : '',
      imageUrl: line.image ?? '',
      unitPrice: line.unitPrice ?? 0,
      lineTotal: line.lineTotal ?? (line.unitPrice ?? 0) * line.qty,
      href: '/product/' + line.id,
      available: line.availableForSale ?? true,
    };
  }
  // Optimistic local line. Prefer the display fields carried from the catalog
  // (Shopify products aren't in the static seed); fall back to the seed for
  // legacy/demo handles.
  const p = getProduct(line.id);
  const name = line.productTitle ?? p?.name;
  if (!name) return null;
  const unitPrice = line.unitPrice ?? p?.price ?? 0;
  return {
    name,
    collection: line.collection ?? p?.collection ?? '',
    imageUrl: line.image ?? p?.images[0] ?? '',
    unitPrice,
    lineTotal: line.lineTotal ?? unitPrice * line.qty,
    href: '/product/' + line.id,
    available: true,
  };
}

export type CartUpsellPayload = {
  id: string;
  eyebrow: string;
  body: string;
  ctaText: string;
  ctaHref: string;
  surface: import('@/lib/cms/types').BannerSurface;
  textColor: import('@/lib/cms/types').BannerTextColor;
  /** Pre-sanitized title HTML, server-side. Empty string if no title. */
  titleHtmlSafe: string;
};

/**
 * Cart-drawer progress nudge for the ₹50,000 free-insured-shipping
 * threshold. Renders an unlocked confirmation past the threshold and a
 * "Add ₹X for free shipping" bar below it. Keep the threshold in sync with
 * `PincodeCheck` and the Shiprocket free-shipping rule.
 */
const FREE_SHIPPING_THRESHOLD = 50_000;

function FreeShippingProgress({ subtotal }: { subtotal: number }) {
  if (subtotal >= FREE_SHIPPING_THRESHOLD) {
    return (
      <div className="cart-shipping-progress complete">
        <div className="cart-shipping-progress-text">
          <span>✓ Free insured shipping unlocked.</span>
        </div>
      </div>
    );
  }
  const remaining = FREE_SHIPPING_THRESHOLD - subtotal;
  const pct = Math.min(
    100,
    Math.max(0, (subtotal / FREE_SHIPPING_THRESHOLD) * 100)
  );
  return (
    <div className="cart-shipping-progress">
      <div className="cart-shipping-progress-text">
        <span>
          Add ₹{remaining.toLocaleString('en-IN')} for free insured shipping
        </span>
      </div>
      <div className="cart-shipping-progress-bar">
        <div
          className="cart-shipping-progress-fill"
          style={{ width: pct + '%' }}
        />
      </div>
    </div>
  );
}


function DrawerBanner({
  banner,
  onCtaClick
}: {
  banner: CartUpsellPayload;
  onCtaClick: () => void;
}) {
  return (
    <aside
      className={`drawer-banner drawer-banner--${banner.surface} drawer-banner-text--${banner.textColor}`}
      data-banner-id={banner.id}
    >
      {banner.eyebrow && <span className="drawer-banner-eyebrow">{banner.eyebrow}</span>}
      {banner.titleHtmlSafe && (
        <h4
          className="drawer-banner-title"
          dangerouslySetInnerHTML={{ __html: banner.titleHtmlSafe }}
        />
      )}
      {banner.body && <p className="drawer-banner-body">{banner.body}</p>}
      {banner.ctaText && banner.ctaHref && (
        <Link
          className="drawer-banner-cta"
          href={banner.ctaHref}
          onClick={onCtaClick}
        >
          {banner.ctaText} <span aria-hidden="true">→</span>
        </Link>
      )}
    </aside>
  );
}

/**
 * Audit S8 — keep the drawer body mounted only while open (plus a brief
 * tail for the slide-out animation). The aside frame stays in the DOM
 * for ARIA continuity; only the heavy contents (cart line list,
 * wishlist items, mobile nav with logo + tel/mailto links) reconcile
 * when the drawer is actually used. First-paint hydration on every
 * route skips the drawer body entirely — that was a big chunk of the
 * "1-3s click lag" before.
 */
/* Audit fix — was 420ms. The cart + wishlist drawer slide-out is
   --d-slow ≈ 600-900ms; on a slow device the body unmounted
   mid-animation and you'd see an empty cream panel slide off-screen.
   Bumped to 900ms so the body persists through the slide-out tail.
   First-paint hydration win (audit S8) is unaffected. */
function useKeepMounted(open: boolean, tailMs = 900): boolean {
  const [keep, setKeep] = useState(open);
  useEffect(() => {
    if (open) {
      setKeep(true);
      return;
    }
    const id = setTimeout(() => setKeep(false), tailMs);
    return () => clearTimeout(id);
  }, [open, tailMs]);
  return keep;
}

export default function Drawers({ cartUpsell }: { cartUpsell?: CartUpsellPayload | null }) {
  const {
    drawer,
    cart,
    wishlist,
    wishlistItems,
    closeDrawers,
    changeCartQty,
    removeFromCart,
    addToCart,
    toggleWishlist,
    checkoutUrl,
    showToast,
  } = useStore();
  const router = useRouter();

  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const cartCloseRef = useRef<HTMLButtonElement>(null);
  const wishlistCloseRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  // Move focus into the opened drawer; restore on close.
  useEffect(() => {
    if (drawer === null) {
      lastFocusedRef.current?.focus?.();
      lastFocusedRef.current = null;
      return;
    }
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      lastFocusedRef.current = document.activeElement;
    }
    // Defer to next tick so the drawer mount has applied.
    const id = requestAnimationFrame(() => {
      if (drawer === 'mobile') mobileCloseRef.current?.focus();
      else if (drawer === 'cart') cartCloseRef.current?.focus();
      else if (drawer === 'wishlist') wishlistCloseRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [drawer]);

  // Audit A5 — focus trap. `inert` blocks SR access to siblings on
  // modern browsers but Safari <15.6 doesn't honour it, so Tab can
  // escape the drawer to the page behind. This effect intercepts
  // Tab / Shift+Tab while a drawer is open and rotates focus among
  // the drawer's own focusable descendants. Esc closes the drawer
  // and restores focus to the trigger (covered by the close-on-Esc
  // handler below).
  useEffect(() => {
    if (drawer === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawers();
        return;
      }
      if (e.key !== 'Tab') return;
      const drawerEl = document.getElementById(
        drawer === 'mobile'
          ? 'drawer-mobile'
          : drawer === 'cart'
            ? 'drawer-cart'
            : 'drawer-wishlist'
      );
      if (!drawerEl) return;
      // Standard focusable selectors. inert subtrees + disabled
      // controls + aria-hidden are excluded.
      const focusables = drawerEl.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer, closeDrawers]);

  const cartQty = cart.reduce((s, l) => s + l.qty, 0);
  const subtotal = cartSubtotal(cart);

  const goToProduct = (id: string) => {
    closeDrawers();
    router.push('/product/' + id);
  };

  const mobileHidden = drawer !== 'mobile';
  const cartHidden = drawer !== 'cart';
  const wishlistHidden = drawer !== 'wishlist';

  // Audit S8 — body-gate flags. Each drawer's inner content renders
  // only when actually used (plus a brief tail for the close
  // animation). The aside frame itself stays in the DOM.
  const renderMobile = useKeepMounted(drawer === 'mobile');
  const renderCart = useKeepMounted(drawer === 'cart');
  const renderWishlist = useKeepMounted(drawer === 'wishlist');

  return (
    <>
      <aside
        className={'drawer-mobile' + (drawer === 'mobile' ? ' open' : '')}
        id="drawer-mobile"
        aria-hidden={mobileHidden}
        // React 18+ supports `inert` natively; pass as string to satisfy DOM.
        {...(mobileHidden ? { inert: '' as unknown as boolean } : {})}
      >
        {renderMobile && (
          <>
            <div className="drawer-mobile-head">
              <Link href="/" onClick={closeDrawers} className="logo" aria-label="Aneira">
                <span className="logo-img logo-img--drawer" />
              </Link>
              <button
                type="button"
                ref={mobileCloseRef}
                className="drawer-mobile-close"
                onClick={closeDrawers}
                aria-label="Close"
              >
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3 3l14 14M3 17 17 3" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </button>
            </div>
            <nav className="drawer-mobile-nav">
              <Link href="/shop" onClick={closeDrawers}>Collections</Link>
              <Link href="/shop/lab-diamond" onClick={closeDrawers}><em>Lab-Grown</em></Link>
              <Link href="/#story" onClick={closeDrawers}>Story</Link>
              <Link href="/#atelier-section" onClick={closeDrawers}>Atelier</Link>
              <Link href="/#trust-section" onClick={closeDrawers}>Trust</Link>
            </nav>
            <div className="drawer-mobile-foot">
              <a href="tel:+919000000000">+91 90000 00000</a>
              <a href="mailto:hello@aneira.co">hello@aneira.co</a>
            </div>
          </>
        )}
      </aside>

      <aside
        className={'drawer-side' + (drawer === 'cart' ? ' open' : '')}
        id="drawer-cart"
        aria-label="Shopping cart"
        aria-hidden={cartHidden}
        {...(cartHidden ? { inert: '' as unknown as boolean } : {})}
      >
        {renderCart && (
        <>
        <div className="drawer-side-head">
          <h3>Cart</h3>
          <span className="count">{cartQty + (cartQty === 1 ? ' item' : ' items')}</span>
          <button
            type="button"
            ref={cartCloseRef}
            className="drawer-side-close"
            onClick={closeDrawers}
            aria-label="Close"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 2l14 14M2 16 16 2" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
        </div>
        <div className="drawer-side-body">
          {cart.length === 0 ? (
            <div className="drawer-empty">
              <div className="drawer-empty-icon">
                <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                  <path
                    d="M8 14h32l-3 28a2 2 0 0 1-2 1.8H13a2 2 0 0 1-2-1.8L8 14Z"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                  <path
                    d="M16 14V9a8 8 0 0 1 16 0v5"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                </svg>
              </div>
              <p>Your cart is quiet for now.</p>
              <div className="sub">Begin with a single piece.</div>
              <Link href="/shop" onClick={closeDrawers} className="btn btn--primary">
                Browse Collections <span className="arrow">→</span>
              </Link>
            </div>
          ) : (
            cart.map((line) => {
              const display = lineDisplay(line);
              if (!display) return null;
              const key = lineKey(line);
              return (
                <div
                  className={'cart-line' + (display.available ? '' : ' cart-line--oos')}
                  key={key}
                >
                  {display.imageUrl && (
                    // Audit A11 — image is mouse convenience for nav; the
                    // .cart-line-name below carries role=link + keyboard
                    // handler. Marking image aria-hidden avoids SR
                    // duplicate "image, name, link name" announcement.
                    <Image
                      className="cart-line-img"
                      src={display.imageUrl}
                      alt=""
                      aria-hidden="true"
                      width={80}
                      height={100}
                      sizes="80px"
                      onClick={() => goToProduct(line.id)}
                    />
                  )}
                  <div className="cart-line-info">
                    <div>
                      <div
                        className="cart-line-name"
                        role="link"
                        tabIndex={0}
                        onClick={() => goToProduct(line.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            goToProduct(line.id);
                          }
                        }}
                      >
                        {display.name}
                      </div>
                      <div className="cart-line-collection">
                        {display.collection}
                        {line.size ? ' · Size ' + line.size : ''}
                        {!display.available && (
                          <span className="cart-line-oos">  · Sold out</span>
                        )}
                      </div>
                    </div>
                    <div className="qty">
                      <button type="button" onClick={() => changeCartQty(key, -1)} aria-label="Decrease">
                        −
                      </button>
                      <span>{line.qty}</span>
                      <button
                        type="button"
                        onClick={() => changeCartQty(key, 1)}
                        aria-label="Increase"
                        disabled={!display.available}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="cart-line-right">
                    <div className="cart-line-price">{inr(display.lineTotal)}</div>
                    <button type="button" className="remove-link" onClick={() => removeFromCart(key)}>
                      Remove
                    </button>
                  </div>
                </div>
              );
            })
          )}
          {cart.length > 0 && cartUpsell && (
            <DrawerBanner banner={cartUpsell} onCtaClick={closeDrawers} />
          )}
        </div>
        {cart.length > 0 && (
          <div className="drawer-side-foot">
            <FreeShippingProgress subtotal={subtotal} />
            <div className="cart-summary-row">
              <span>Subtotal</span>
              <span>{inr(subtotal)}</span>
            </div>
            <div className="cart-summary-row">
              <span>Shipping</span>
              <span>Calculated at checkout</span>
            </div>
            <div className="cart-summary-row total">
              <span>Total</span>
              <span className="amount">{inr(subtotal)}</span>
            </div>
            {/*
              Audit fix — was `router.push('/checkout')` which routed
              the customer to our Cashfree-backed custom checkout. That
              path is BROKEN end-to-end: Cashfree takes payment but
              NOTHING in the codebase converts the Cashfree PAID state
              into a Shopify order. No `orders/paid` webhook fires,
              the invoice pipeline never runs, the Shiprocket pipeline
              never runs, /account/orders shows nothing, the customer
              has paid real money and we have zero record.

              Until that bridge is built (see
              docs/CASHFREE-CHECKOUT-GAP.md), all cart checkouts use
              Shopify's hosted checkout via the cart's checkoutUrl.
              That path is the canonical headless flow: Shopify
              creates the order, fires orders/paid, our invoice +
              Shiprocket orchestrators take over.

              When Shopify cart isn't ready (null checkoutUrl, e.g.
              stub env in dev), button shows a soft "Checkout
              unavailable" toast rather than starting a flow that
              loses money.
            */}
            <button
              type="button"
              className="btn btn--primary btn--block cart-checkout"
              onClick={() => {
                closeDrawers();
                if (checkoutUrl) {
                  window.location.href = checkoutUrl;
                } else {
                  showToast(
                    'Checkout is not available yet. Please try again in a moment.',
                    'error',
                  );
                }
              }}
              title="Review your order and pay securely on Shopify's hosted checkout"
              disabled={!checkoutUrl}
            >
              Proceed to Checkout <span className="arrow">→</span>
            </button>
            <p className="cart-note">Secure checkout · GST inclusive · Insured shipping</p>
          </div>
        )}
        </>
        )}
      </aside>

      <aside
        className={'drawer-side' + (drawer === 'wishlist' ? ' open' : '')}
        id="drawer-wishlist"
        aria-label="Wishlist"
        aria-hidden={wishlistHidden}
        {...(wishlistHidden ? { inert: '' as unknown as boolean } : {})}
      >
        {renderWishlist && (
        <>
        <div className="drawer-side-head">
          <h3>Wishlist</h3>
          <span className="count">{wishlist.size} saved</span>
          <button
            type="button"
            ref={wishlistCloseRef}
            className="drawer-side-close"
            onClick={closeDrawers}
            aria-label="Close"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 2l14 14M2 16 16 2" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
        </div>
        <div className="drawer-side-body">
          {wishlist.size === 0 ? (
            <div className="drawer-empty">
              <div className="drawer-empty-icon">
                <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                  <path
                    d="M24 42s-18-11-18-25a10 10 0 0 1 18-6 10 10 0 0 1 18 6c0 14-18 25-18 25Z"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                </svg>
              </div>
              <p>No saved pieces yet.</p>
              <div className="sub">Tap the heart on any piece to save it here.</div>
              <Link href="/shop" onClick={closeDrawers} className="btn btn--primary">
                Browse Pieces <span className="arrow">→</span>
              </Link>
            </div>
          ) : (
            [...wishlist].map((id) => {
              // Prefer the persisted display payload (Shopify products aren't
              // in the static seed); fall back to the seed for legacy saves.
              const seed = getProduct(id);
              const item = wishlistItems[id];
              const name = item?.name ?? seed?.name;
              if (!name) return null;
              const image = item?.image ?? seed?.images[0] ?? '';
              const collection = item?.collection ?? seed?.collection ?? '';
              const price = item?.price ?? seed?.price ?? 0;
              const display: import('./StoreProvider').ProductDisplay = {
                name,
                collection,
                image,
                price,
                variantId: item?.variantId,
              };
              return (
                <div className="wishlist-line" key={id}>
                  {image && (
                    <Image
                      className="wishlist-line-img"
                      src={image}
                      alt=""
                      aria-hidden="true"
                      width={80}
                      height={100}
                      sizes="80px"
                      onClick={() => goToProduct(id)}
                    />
                  )}
                  <div className="wishlist-line-info">
                    <div>
                      {/* Audit A1 — was a div with onClick, unreachable by
                          keyboard / SR. Now a role=link with Enter/Space
                          handler. Image alongside is now aria-hidden (it's
                          decorative; SR users navigate via this name). */}
                      <div
                        className="wishlist-line-name cart-line-name"
                        role="link"
                        tabIndex={0}
                        onClick={() => goToProduct(id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            goToProduct(id);
                          }
                        }}
                      >
                        {name}
                      </div>
                      <div className="cart-line-collection">{collection}</div>
                    </div>
                  </div>
                  <div className="wishlist-line-actions">
                    <div className="wishlist-line-price">{inr(price)}</div>
                    <button
                      type="button"
                      className="wishlist-line-add"
                      onClick={() => {
                        addToCart(id, 1, undefined, display.variantId, display);
                        toggleWishlist(id, display);
                      }}
                    >
                      Add to Cart
                    </button>
                    <button type="button" className="remove-link" onClick={() => toggleWishlist(id, display)}>
                      Remove
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        </>
        )}
      </aside>

      <div
        className={'overlay' + (drawer ? ' show' : '')}
        onClick={closeDrawers}
      />
    </>
  );
}
