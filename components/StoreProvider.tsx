'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  getProduct,
  inr,
  isStubVariantId,
  resolveVariantId,
  type Product,
} from '@/lib/products';
import type { CartSnapshot } from '@/lib/shopify/cart-shape';
import {
  classifyCartActionError,
  classifyCartActionResult,
  type CartSyncOutcome,
} from '@/lib/cart/classify-error';
import { track } from '@/lib/analytics/track';

/**
 * Lightweight display payload carried from the catalog-backed components
 * (ProductCard / PDPView) into the store. The catalog is Shopify-sourced, so
 * the store can NOT resolve a handle via the static seed `getProduct` — that
 * only knows the 13 demo pieces. Passing the display fields at the call site
 * lets the optimistic cart line and the wishlist render real Shopify products
 * with no seed dependency. */
export type ProductDisplay = {
  name: string;
  collection: string;
  image: string;
  price: number;
  /** Default variant GID. Lets the wishlist "Add to Cart" create a real
   *  Shopify cart line instead of falling back to a stub variant. */
  variantId?: string;
};

export type CartLine = {
  /** Product handle. Stays as the primary identifier for backward compat
   *  with code that does `getProduct(line.id)` (Drawers, AddToCartButton). */
  id: string;
  qty: number;
  size?: string;
  /** Collection label carried from the catalog for optimistic local lines
   *  (Shopify products aren't in the seed). Server-cart lines ignore this. */
  collection?: string;
  /** Shopify extensions, populated when the server cart is active. S2.2
   *  Drawers refactor will start consuming these. */
  lineId?: string;
  variantId?: string;
  productTitle?: string;
  variantTitle?: string;
  image?: string;
  unitPrice?: number;
  lineTotal?: number;
  availableForSale?: boolean;
};
export type DrawerName = 'cart' | 'wishlist' | 'mobile' | null;

export type ToastTone = 'success' | 'error';
export type ToastState = { msg: string; tone: ToastTone };

type StoreContextValue = {
  cart: CartLine[];
  wishlist: Set<string>;
  wishlistItems: Record<string, WishlistItem>;
  drawer: DrawerName;
  toastMessage: ToastState | null;
  cartBump: number;
  /** Shopify-hosted checkout URL, populated once a real server cart exists. */
  checkoutUrl: string | null;
  /** Customer sign-in state. null while loading. */
  signedIn: boolean | null;
  /** Redirect a guest to the customer login, returning to the current page. */
  goToLogin: () => void;
  addToCart: (
    id: string,
    qty?: number,
    size?: string,
    variantIdOverride?: string,
    display?: ProductDisplay
  ) => void;
  changeCartQty: (key: string, delta: number) => void;
  removeFromCart: (key: string) => void;
  /** Empty the cart (local + server view). Used after a completed payment. */
  clearCart: () => void;
  toggleWishlist: (id: string, display?: ProductDisplay) => void;
  openDrawer: (name: Exclude<DrawerName, null>) => void;
  closeDrawers: () => void;
  showToast: (msg: string, tone?: ToastTone) => void;
  isWished: (id: string) => boolean;
};

const StoreContext = createContext<StoreContextValue | null>(null);

/**
 * Audit S6 — wishlist-only context. ProductCard (and any other component
 * that only needs `isWished` / `toggleWishlist`) subscribes here so it
 * does NOT re-render on cart / drawer / toast / cartBump / checkoutUrl
 * mutations. On a 12-card shop page that prevented ~100 unnecessary
 * re-renders per cart change. `useStore` still exposes the wishlist for
 * backward compat — but `useWishlist` is now the preferred hook for
 * pure wishlist consumers.
 */
/** Persisted display payload for a wishlisted piece. Stored alongside the id
 *  set so the wishlist drawer can render Shopify products (not in the seed). */
export type WishlistItem = ProductDisplay & { id: string };

type WishlistContextValue = {
  wishlist: Set<string>;
  /** id → display payload for rendering the wishlist drawer without the seed. */
  wishlistItems: Record<string, WishlistItem>;
  toggleWishlist: (id: string, display?: ProductDisplay) => void;
  isWished: (id: string) => boolean;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

const lineKey = (l: CartLine) => (l.size ? l.id + ':' + l.size : l.id);

const STORAGE_KEYS = {
  cart: 'aneira.cart',
  wishlist: 'aneira.wishlist',
  wishlistItems: 'aneira.wishlist.items',
  // Audit fix — last-known sign-in state. Persisted across page loads
  // so we can detect a true → false transition (= sign-out) at mount
  // and wipe per-customer localStorage. Without this the previous
  // customer's wishlist + cart leaked to whoever signed in next on
  // the same browser. Stored as '1' (signed in) or '0' (signed out).
  lastSignedIn: 'aneira.lastSignedIn',
};

const loadJSON = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

/**
 * Translate a CartSnapshot into the backward-compatible CartLine[] view.
 *
 * The server cart wins when present — existing call sites (Drawers,
 * AddToCartButton) keep working because `id` is still the product handle.
 * S2.2 will start reading the extension fields (lineId, variantId, image,
 * unitPrice, lineTotal) directly off the cart line.
 */
function deriveCart(server: CartSnapshot | null, local: CartLine[]): CartLine[] {
  if (!server) return local;
  return server.lines.map((l) => ({
    id: l.productHandle,
    qty: l.quantity,
    size: l.selectedOptions?.find((o) => o.name.toLowerCase() === 'size')?.value,
    lineId: l.id,
    variantId: l.merchandiseId,
    productTitle: l.productTitle,
    variantTitle: l.variantTitle,
    image: l.image?.url,
    unitPrice: l.price ? Number(l.price.amount) : undefined,
    lineTotal: Number(l.totalAmount.amount),
    availableForSale: l.availableForSale,
  }));
}

/**
 * Best-effort dynamic imports of the Shopify cart action wrappers.
 *
 * Stage H finish: `syncAddToCart` now returns a discriminated outcome so
 * the caller can distinguish the OOS race (server `ConflictError`, surfaced
 * via `result.serverError.code === 'conflict'`) from generic failures.
 *
 * IMPORTANT: `result.serverError` is an OBJECT (`ActionErrorPayload`), NOT
 * a string. We discriminate on `.code` — see `lib/cart/classify-error.ts`.
 *
 *  - `ok: true`     → real server cart, drives the UI.
 *  - `out_of_stock` → race lost; surface the "just claimed" toast + revert.
 *  - `error`        → stub mode / unauthenticated / transport failure;
 *                     keep the optimistic local cart and the success toast.
 */
async function syncAddToCart(
  variantId: string,
  quantity: number
): Promise<CartSyncOutcome<CartSnapshot>> {
  if (isStubVariantId(variantId)) return { ok: false, reason: 'error' };
  try {
    const { addToCartAction } = await import('@/actions/shopify-cart');
    const result = await addToCartAction({ merchandiseId: variantId, quantity });
    return classifyCartActionResult(result, (data) => data?.cart ?? null);
  } catch (err) {
    return { ok: false, reason: classifyCartActionError(err) };
  }
}

async function syncUpdateCartLine(
  lineId: string,
  quantity: number
): Promise<CartSnapshot | null> {
  try {
    const { updateCartLineAction } = await import('@/actions/shopify-cart');
    const result = await updateCartLineAction({ id: lineId, quantity });
    return result?.data?.cart ?? null;
  } catch {
    return null;
  }
}

async function syncRemoveFromCart(lineId: string): Promise<CartSnapshot | null> {
  try {
    const { removeFromCartAction } = await import('@/actions/shopify-cart');
    const result = await removeFromCartAction({ lineIds: [lineId] });
    return result?.data?.cart ?? null;
  } catch {
    return null;
  }
}

async function syncToggleWishlist(variantId: string): Promise<void> {
  if (isStubVariantId(variantId)) return;
  try {
    const { toggleWishlistAction } = await import('@/actions/shopify-wishlist');
    await toggleWishlistAction({ variantId });
  } catch {
    /* swallow */
  }
}

/** Match a CartLine view-key (`handle` or `handle:size`) to a server cart line. */
function findServerLineByKey(
  server: CartSnapshot,
  key: string
): CartSnapshot['lines'][number] | undefined {
  return server.lines.find((l) => {
    const sizeOpt = l.selectedOptions?.find(
      (o) => o.name.toLowerCase() === 'size'
    )?.value;
    const k = sizeOpt ? `${l.productHandle}:${sizeOpt}` : l.productHandle;
    return k === key;
  });
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [localCart, setLocalCart] = useState<CartLine[]>([]);
  const [serverCart, setServerCart] = useState<CartSnapshot | null>(null);
  const [wishlist, setWishlist] = useState<Set<string>>(() => new Set());
  const [wishlistItems, setWishlistItems] = useState<Record<string, WishlistItem>>(
    {}
  );
  const [drawer, setDrawer] = useState<DrawerName>(null);
  const [toastMessage, setToastMessage] = useState<ToastState | null>(null);
  const [cartBump, setCartBump] = useState(0);
  // Gate persistence until after the initial localStorage hydration, so the
  // empty initial state never overwrites a stored cart/wishlist on mount.
  const [hydrated, setHydrated] = useState(false);
  // Customer sign-in state (from /api/me, same source as the nav). null while
  // loading. Guests are sent to login before they can add to the cart.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  // Server cart is the source of truth when present; otherwise stub mode
  // falls back to the optimistic local cart that backs the localStorage.
  const cart = useMemo(
    () => deriveCart(serverCart, localCart),
    [serverCart, localCart]
  );
  const checkoutUrl = serverCart?.checkoutUrl ?? null;

  // Hydrate from localStorage + pull initial server cart after mount
  // (avoids SSR mismatch). Stub env → fetchServerCart returns null silently
  // and the localStorage cart drives the UI.
  useEffect(() => {
    setLocalCart(loadJSON<CartLine[]>(STORAGE_KEYS.cart, []));
    setWishlist(new Set(loadJSON<string[]>(STORAGE_KEYS.wishlist, [])));
    setWishlistItems(
      loadJSON<Record<string, WishlistItem>>(STORAGE_KEYS.wishlistItems, {})
    );
    setHydrated(true);
  }, []);

  // Resolve sign-in state once on mount (cookie-backed customer session).
  // Audit fix — also detect a true → false transition vs the
  // previously persisted state (= sign-out happened during the page
  // we just navigated away from) and wipe per-customer localStorage.
  // Without this the next customer to sign in on the same browser
  // inherited the previous customer's wishlist + cart.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { signedIn: false }))
      .then((d) => {
        if (cancelled) return;
        const isSignedIn = Boolean(d?.signedIn);
        setSignedIn(isSignedIn);
        try {
          const last = window.localStorage.getItem(STORAGE_KEYS.lastSignedIn);
          if (last === '1' && !isSignedIn) {
            // Signed-out transition. Drop per-customer caches; keep
            // signature pieces / collections / other browse state.
            window.localStorage.removeItem(STORAGE_KEYS.cart);
            window.localStorage.removeItem(STORAGE_KEYS.wishlist);
            window.localStorage.removeItem(STORAGE_KEYS.wishlistItems);
            setLocalCart([]);
            setWishlist(new Set());
            setWishlistItems({});
          }
          window.localStorage.setItem(
            STORAGE_KEYS.lastSignedIn,
            isSignedIn ? '1' : '0',
          );
        } catch {
          /* localStorage unavailable — best-effort */
        }
      })
      .catch(() => {
        if (!cancelled) setSignedIn(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Send a guest to the Shopify customer login, returning to the current page
  // afterwards (so they land back on the product they were viewing).
  const goToLogin = useCallback(() => {
    const returnTo = window.location.pathname + window.location.search;
    window.location.href =
      '/api/auth/login?returnTo=' + encodeURIComponent(returnTo);
  }, []);

  // Persist local cart. Gated on `hydrated` so the empty initial state can't
  // clobber the stored cart before hydration runs.
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(localCart));
    } catch {}
  }, [localCart, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.wishlist,
        JSON.stringify([...wishlist])
      );
    } catch {}
  }, [wishlist, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.wishlistItems,
        JSON.stringify(wishlistItems)
      );
    } catch {}
  }, [wishlistItems, hydrated]);

  const showToast = useCallback((msg: string, tone: ToastTone = 'success') => {
    setToastMessage({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 2400);
    return () => clearTimeout(t);
  }, [toastMessage]);

  // body scroll lock when any drawer is open
  useEffect(() => {
    if (drawer) document.body.classList.add('no-scroll');
    else document.body.classList.remove('no-scroll');
  }, [drawer]);

  // ESC closes drawers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const addToCart = useCallback(
    (
      id: string,
      qty = 1,
      size?: string,
      variantIdOverride?: string,
      display?: ProductDisplay
    ) => {
      // Require sign-in before adding to the cart: a guest is sent to the
      // login page first, then returned to the product they were viewing.
      if (signedIn === false) {
        goToLogin();
        return;
      }
      // The catalog is Shopify-sourced, so `getProduct` (static seed) only
      // resolves the demo pieces. Prefer the display payload passed by the
      // caller (ProductCard / PDPView carry the real FEProduct); fall back to
      // the seed for stub mode. Do NOT bail when both miss — a real Shopify
      // handle has no seed entry, and bailing here silently broke add-to-cart
      // for the entire live catalog.
      const p = getProduct(id);
      const name = display?.name ?? p?.name ?? 'Your piece';
      const price = display?.price ?? p?.price ?? 0;
      // Optimistic local update — covers stub mode and the moment before
      // the server cart round-trips. Carry display fields so the line renders
      // immediately even for Shopify products absent from the seed.
      setLocalCart((prev) => {
        const key = size ? id + ':' + size : id;
        const found = prev.find((l) => lineKey(l) === key);
        if (found) {
          return prev.map((l) => (l === found ? { ...l, qty: l.qty + qty } : l));
        }
        return [
          ...prev,
          {
            id,
            qty,
            size,
            collection: display?.collection ?? p?.collection,
            productTitle: display?.name ?? p?.name,
            image: display?.image ?? p?.images[0],
            unitPrice: price,
          },
        ];
      });
      setCartBump((n) => n + 1);
      setDrawer('cart');

      // Stage H finish: defer the success toast until the server round-trips
      // so the OOS race can replace it without flashing two toasts. The sync
      // resolves on a microtask in stub mode (no visible lag); in the real
      // env it resolves once the action returns.
      const variantId = variantIdOverride ?? resolveVariantId(id, size);

      // Analytics — Stage K. No-op without consent + PostHog config.
      track('add_to_cart', {
        productId: id,
        variantId,
        qty,
        price,
        size,
      });
      // The cart is local-only (computed prices + Cashfree payment), so we do
      // NOT adopt the Shopify server cart for display — that would show the
      // raw variant price (often ₹0 for gold-rate-priced pieces). We still
      // call the sync purely for the live out-of-stock check on one-of-a-kind
      // pieces, reverting the optimistic add if the piece was just claimed.
      void syncAddToCart(variantId, qty).then((result) => {
        if (!result.ok && result.reason === 'out_of_stock') {
          // Race lost: surface the toast and revert the optimistic local
          // mutation. Best-effort — undo exactly the quantity we added so
          // any pre-existing line survives.
          showToast('This piece was just claimed by another buyer.', 'error');
          setLocalCart((prev) =>
            prev
              .map((l) =>
                lineKey(l) === lineKey({ id, qty, size })
                  ? { ...l, qty: Math.max(0, l.qty - qty) }
                  : l
              )
              .filter((l) => l.qty > 0)
          );
        } else {
          // Stub mode / generic error — keep the optimistic local cart
          // visible and fire the original success toast so we don't
          // regress the default-env happy path.
          showToast(name + ' added', 'success');
        }
      });
    },
    [showToast, signedIn, goToLogin]
  );

  const changeCartQty = useCallback(
    (key: string, delta: number) => {
      if (serverCart) {
        const line = findServerLineByKey(serverCart, key);
        if (!line) return;
        const nextQty = line.quantity + delta;
        if (nextQty <= 0) {
          void syncRemoveFromCart(line.id).then((updated) => {
            if (updated) setServerCart(updated);
          });
        } else {
          void syncUpdateCartLine(line.id, nextQty).then((updated) => {
            if (updated) setServerCart(updated);
          });
        }
        return;
      }
      // Stub mode — purely local mutation.
      setLocalCart((prev) =>
        prev
          .map((l) => (lineKey(l) === key ? { ...l, qty: l.qty + delta } : l))
          .filter((l) => l.qty > 0)
      );
    },
    [serverCart]
  );

  const removeFromCart = useCallback(
    (key: string) => {
      if (serverCart) {
        const line = findServerLineByKey(serverCart, key);
        if (!line) return;
        void syncRemoveFromCart(line.id).then((updated) => {
          if (updated) setServerCart(updated);
        });
        return;
      }
      // Stub mode — drop the local line.
      setLocalCart((prev) => prev.filter((l) => lineKey(l) !== key));
    },
    [serverCart]
  );

  const toggleWishlist = useCallback(
    (id: string, display?: ProductDisplay) => {
      const adding = !wishlist.has(id);
      setWishlist((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      // Maintain the display map so the wishlist drawer can render Shopify
      // products (which the static seed `getProduct` doesn't know).
      setWishlistItems((prev) => {
        if (adding) {
          const p = getProduct(id);
          const item: WishlistItem = {
            id,
            name: display?.name ?? p?.name ?? 'Saved piece',
            collection: display?.collection ?? p?.collection ?? '',
            image: display?.image ?? p?.images[0] ?? '',
            price: display?.price ?? p?.price ?? 0,
            variantId: display?.variantId,
          };
          return { ...prev, [id]: item };
        }
        const next = { ...prev };
        delete next[id];
        return next;
      });
      showToast(
        adding
          ? `${display?.name ?? getProduct(id)?.name ?? 'Piece'} saved`
          : 'Removed from wishlist'
      );

      // Best-effort Supabase wishlist sync (no-op when stub variant or
      // unauthenticated customer).
      void syncToggleWishlist(resolveVariantId(id));
    },
    [showToast, wishlist]
  );

  const clearCart = useCallback(() => {
    setLocalCart([]);
    setServerCart(null);
    try {
      window.localStorage.removeItem(STORAGE_KEYS.cart);
    } catch {}
  }, []);

  const openDrawer = useCallback((name: Exclude<DrawerName, null>) => setDrawer(name), []);
  const closeDrawers = useCallback(() => setDrawer(null), []);
  const isWished = useCallback((id: string) => wishlist.has(id), [wishlist]);

  const value = useMemo<StoreContextValue>(
    () => ({
      cart,
      wishlist,
      wishlistItems,
      drawer,
      toastMessage,
      cartBump,
      checkoutUrl,
      signedIn,
      goToLogin,
      addToCart,
      changeCartQty,
      removeFromCart,
      clearCart,
      toggleWishlist,
      openDrawer,
      closeDrawers,
      showToast,
      isWished,
    }),
    [
      cart,
      wishlist,
      wishlistItems,
      drawer,
      toastMessage,
      cartBump,
      checkoutUrl,
      signedIn,
      goToLogin,
      addToCart,
      changeCartQty,
      removeFromCart,
      clearCart,
      toggleWishlist,
      openDrawer,
      closeDrawers,
      showToast,
      isWished,
    ]
  );

  // Narrow wishlist-only value. Re-rendered only when the wishlist Set
  // (or its mutators) actually change — NOT on cart / drawer / toast
  // mutations. Subscribers via `useWishlist()` skip the grid-wide
  // thrash that the full `useStore()` would cause.
  const wishlistValue = useMemo<WishlistContextValue>(
    () => ({ wishlist, wishlistItems, toggleWishlist, isWished }),
    [wishlist, wishlistItems, toggleWishlist, isWished]
  );

  return (
    <StoreContext.Provider value={value}>
      <WishlistContext.Provider value={wishlistValue}>
        {children}
      </WishlistContext.Provider>
    </StoreContext.Provider>
  );
}

/**
 * Narrow hook for components that only need wishlist state. Avoids the
 * re-render thrash that subscribing to the full Store value causes on
 * every cart / drawer / toast mutation. ProductCard uses this.
 */
export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used inside <StoreProvider>');
  return ctx;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

export function cartSubtotal(cart: CartLine[]): number {
  return cart.reduce((sum, l) => {
    if (l.lineTotal != null) return sum + l.lineTotal;
    // Optimistic local lines carry unitPrice from the catalog display payload;
    // fall back to the static seed only for legacy/demo handles.
    if (l.unitPrice != null) return sum + l.unitPrice * l.qty;
    const p = getProduct(l.id);
    return p ? sum + p.price * l.qty : sum;
  }, 0);
}

export { lineKey, inr };
export type { Product };
