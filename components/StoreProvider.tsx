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

export type CartLine = {
  /** Product handle. Stays as the primary identifier for backward compat
   *  with code that does `getProduct(line.id)` (Drawers, AddToCartButton). */
  id: string;
  qty: number;
  size?: string;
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
  drawer: DrawerName;
  toastMessage: ToastState | null;
  cartBump: number;
  /** Shopify-hosted checkout URL, populated once a real server cart exists. */
  checkoutUrl: string | null;
  addToCart: (
    id: string,
    qty?: number,
    size?: string,
    variantIdOverride?: string
  ) => void;
  changeCartQty: (key: string, delta: number) => void;
  removeFromCart: (key: string) => void;
  toggleWishlist: (id: string) => void;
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
type WishlistContextValue = {
  wishlist: Set<string>;
  toggleWishlist: (id: string) => void;
  isWished: (id: string) => boolean;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

const lineKey = (l: CartLine) => (l.size ? l.id + ':' + l.size : l.id);

const STORAGE_KEYS = { cart: 'aneira.cart', wishlist: 'aneira.wishlist' };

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

async function fetchServerCart(): Promise<CartSnapshot | null> {
  try {
    const { getCartAction } = await import('@/actions/shopify-cart');
    const result = await getCartAction();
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
  const [drawer, setDrawer] = useState<DrawerName>(null);
  const [toastMessage, setToastMessage] = useState<ToastState | null>(null);
  const [cartBump, setCartBump] = useState(0);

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
    let cancelled = false;
    setLocalCart(loadJSON<CartLine[]>(STORAGE_KEYS.cart, []));
    setWishlist(new Set(loadJSON<string[]>(STORAGE_KEYS.wishlist, [])));
    void fetchServerCart().then((c) => {
      if (!cancelled) setServerCart(c);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist local cart only — server cart rehydrates from Shopify on next mount.
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(localCart));
    } catch {}
  }, [localCart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.wishlist,
        JSON.stringify([...wishlist])
      );
    } catch {}
  }, [wishlist]);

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
    (id: string, qty = 1, size?: string, variantIdOverride?: string) => {
      const p = getProduct(id);
      if (!p) return;
      // Optimistic local update — covers stub mode and the moment before
      // the server cart round-trips.
      setLocalCart((prev) => {
        const key = size ? id + ':' + size : id;
        const found = prev.find((l) => lineKey(l) === key);
        if (found) {
          return prev.map((l) => (l === found ? { ...l, qty: l.qty + qty } : l));
        }
        return [...prev, { id, qty, size }];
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
        price: p.price,
        size,
      });
      void syncAddToCart(variantId, qty).then((result) => {
        if (result.ok) {
          setServerCart(result.data);
          // Reservation hold cue. Server holds the variant for 12 minutes
          // (lib/inventory/reservations.ts HOLD_DURATION_MS). The customer
          // had no idea — audit F8. The toast keeps it quiet — luxury
          // voice, not "ONLY 5 LEFT IN STOCK". One-of-one pieces means
          // the hold actually matters.
          showToast(p.name + ' — held for you for 12 minutes', 'success');
        } else if (result.reason === 'out_of_stock') {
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
          showToast(p.name + ' added', 'success');
        }
      });
    },
    [showToast]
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
    (id: string) => {
      setWishlist((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
          showToast('Removed from wishlist');
        } else {
          next.add(id);
          const p = getProduct(id);
          if (p) showToast(p.name + ' saved');
        }
        return next;
      });

      // Best-effort Supabase wishlist sync (no-op when stub variant or
      // unauthenticated customer).
      void syncToggleWishlist(resolveVariantId(id));
    },
    [showToast]
  );

  const openDrawer = useCallback((name: Exclude<DrawerName, null>) => setDrawer(name), []);
  const closeDrawers = useCallback(() => setDrawer(null), []);
  const isWished = useCallback((id: string) => wishlist.has(id), [wishlist]);

  const value = useMemo<StoreContextValue>(
    () => ({
      cart,
      wishlist,
      drawer,
      toastMessage,
      cartBump,
      checkoutUrl,
      addToCart,
      changeCartQty,
      removeFromCart,
      toggleWishlist,
      openDrawer,
      closeDrawers,
      showToast,
      isWished,
    }),
    [
      cart,
      wishlist,
      drawer,
      toastMessage,
      cartBump,
      checkoutUrl,
      addToCart,
      changeCartQty,
      removeFromCart,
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
    () => ({ wishlist, toggleWishlist, isWished }),
    [wishlist, toggleWishlist, isWished]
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
    const p = getProduct(l.id);
    return p ? sum + p.price * l.qty : sum;
  }, 0);
}

export { lineKey, inr };
export type { Product };
