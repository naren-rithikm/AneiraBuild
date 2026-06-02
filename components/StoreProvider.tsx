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

export type CartLine = { id: string; qty: number; size?: string };
export type DrawerName = 'cart' | 'wishlist' | 'mobile' | null;

type StoreContextValue = {
  cart: CartLine[];
  wishlist: Set<string>;
  drawer: DrawerName;
  toastMessage: string | null;
  cartBump: number;
  /** Shopify-hosted checkout URL, populated once a real server cart exists. */
  checkoutUrl: string | null;
  addToCart: (id: string, qty?: number, size?: string) => void;
  changeCartQty: (key: string, delta: number) => void;
  removeFromCart: (key: string) => void;
  toggleWishlist: (id: string) => void;
  openDrawer: (name: Exclude<DrawerName, null>) => void;
  closeDrawers: () => void;
  showToast: (msg: string) => void;
  isWished: (id: string) => boolean;
};

const StoreContext = createContext<StoreContextValue | null>(null);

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
 * Best-effort dynamic import of the Shopify cart action wrapper.
 *
 * When the env still uses stub tokens or the user isn't authenticated, every
 * action call rejects — we swallow the error and keep the local cart usable.
 * Once real env arrives, the same code path silently lights up: the next
 * `getCheckoutUrl()` returns a working `cart.checkoutUrl`, and Phase 5's
 * checkout button starts redirecting to Shopify.
 */
async function syncAddToCart(variantId: string, quantity: number): Promise<string | null> {
  if (isStubVariantId(variantId)) return null;
  try {
    const { addToCartAction } = await import('@/actions/shopify-cart');
    const result = await addToCartAction({ merchandiseId: variantId, quantity });
    return result?.data?.cart.checkoutUrl ?? null;
  } catch {
    return null;
  }
}

async function syncRemoveFromCart(lineId: string): Promise<void> {
  try {
    const { removeFromCartAction } = await import('@/actions/shopify-cart');
    await removeFromCartAction({ lineIds: [lineId] });
  } catch {
    /* swallow */
  }
}

async function fetchCheckoutUrl(): Promise<string | null> {
  try {
    const { getCartAction } = await import('@/actions/shopify-cart');
    const result = await getCartAction();
    return result?.data?.cart?.checkoutUrl ?? null;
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

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [wishlist, setWishlist] = useState<Set<string>>(() => new Set());
  const [drawer, setDrawer] = useState<DrawerName>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [cartBump, setCartBump] = useState(0);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);

  // Hydrate from localStorage after mount (avoids SSR mismatch)
  useEffect(() => {
    setCart(loadJSON<CartLine[]>(STORAGE_KEYS.cart, []));
    setWishlist(new Set(loadJSON<string[]>(STORAGE_KEYS.wishlist, [])));
  }, []);

  // Pull initial checkout URL from any existing server cart. Stub env →
  // returns null silently and Drawers falls back to its toast.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const url = await fetchCheckoutUrl();
      if (!cancelled) setCheckoutUrl(url);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist on change
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cart));
    } catch {}
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.wishlist,
        JSON.stringify([...wishlist])
      );
    } catch {}
  }, [wishlist]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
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
    (id: string, qty = 1, size?: string) => {
      const p = getProduct(id);
      if (!p) return;
      setCart((prev) => {
        const key = size ? id + ':' + size : id;
        const found = prev.find((l) => lineKey(l) === key);
        if (found) {
          return prev.map((l) => (l === found ? { ...l, qty: l.qty + qty } : l));
        }
        return [...prev, { id, qty, size }];
      });
      setCartBump((n) => n + 1);
      setDrawer('cart');
      showToast(p.name + ' added');

      // Best-effort Shopify cart sync. Stub variant IDs short-circuit;
      // real variant IDs (once Shopify env is live + products carry real
      // variants) populate the checkoutUrl for the Phase 5 redirect button.
      const variantId = resolveVariantId(id, size);
      void syncAddToCart(variantId, qty).then((url) => {
        if (url) setCheckoutUrl(url);
      });
    },
    [showToast]
  );

  const changeCartQty = useCallback((key: string, delta: number) => {
    setCart((prev) => {
      const next = prev
        .map((l) => (lineKey(l) === key ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0);
      return next;
    });
  }, []);

  const removeFromCart = useCallback((key: string) => {
    setCart((prev) => prev.filter((l) => lineKey(l) !== key));
    // No mapping from local line key → Shopify line GID without the server
    // cart snapshot; client-side remove drops the local line, server cart
    // diverges. Resync on next addToCart.
    void syncRemoveFromCart(key);
  }, []);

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

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

export function cartSubtotal(cart: CartLine[]): number {
  return cart.reduce((s, l) => {
    const p = getProduct(l.id);
    return p ? s + p.price * l.qty : s;
  }, 0);
}

export { lineKey, inr };
export type { Product };
