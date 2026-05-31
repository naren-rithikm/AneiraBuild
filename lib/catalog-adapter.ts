/**
 * Catalog adapter — Shopify Storefront API, static fallback in dev only.
 *
 * Public API (preserved from the pre-Shopify version so call sites do not
 * change):
 *   loadAllProducts()                       → FEProduct[]
 *   loadProductsByCollection(collectionKey) → FEProduct[]
 *   loadProductByHandle(handle)             → FEProduct | undefined
 *   loadSignatureProducts()                 → FEProduct[]
 *   loadRelatedFor(handle)                  → FEProduct[]
 *
 * Behaviour:
 *   - Hits Shopify Storefront API first via `lib/shopify/catalog`.
 *   - Maps with `toFEProduct`.
 *   - In **dev** (or while env still uses `stub_*` tokens), falls back to
 *     the static seed in `lib/products.ts` so the UI keeps rendering before
 *     real Shopify env is wired.
 *   - In **production with real env**, fallback is disabled — Shopify
 *     errors propagate so we never silently serve stale data.
 */

import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import {
  COLLECTION_LABELS,
  FILTERS,
  HOME_SIGNATURE_IDS,
  PRODUCTS as STATIC_PRODUCTS,
} from './products';
import { toFEProduct } from '@/lib/shopify/adapter';
import {
  fetchCollectionByHandle,
  fetchProductByHandle,
  fetchProducts,
} from '@/lib/shopify/catalog';
import type { FEProduct } from '@/lib/catalog-types';

export type { FEProduct } from '@/lib/catalog-types';
export { COLLECTION_LABELS, FILTERS, HOME_SIGNATURE_IDS };

const STATIC_BY_ID = new Map(STATIC_PRODUCTS.map((p) => [p.id, p]));

/**
 * Returns true when the environment is dev OR the Shopify token is still a
 * placeholder. In either case we render static seed on Shopify failures so
 * the UI keeps working before real env is wired.
 */
export function shouldUseStaticFallback(): boolean {
  if (env.NODE_ENV !== 'production') return true;
  return env.SHOPIFY_STOREFRONT_API_TOKEN.startsWith('stub_');
}

function fallbackOrThrow<T>(err: unknown, fallback: () => T, ctx: string): T {
  if (shouldUseStaticFallback()) {
    logger.warn({ err, ctx }, 'catalog-adapter: Shopify failed, using static seed');
    return fallback();
  }
  throw err instanceof Error ? err : new Error(`${ctx}: unknown error`);
}

export async function loadAllProducts(): Promise<FEProduct[]> {
  try {
    const products = await fetchProducts({ first: 100, sortKey: 'BEST_SELLING' });
    if (products.length > 0) return products.map(toFEProduct);
    return fallbackOrThrow(
      new Error('Shopify returned zero products'),
      () => STATIC_PRODUCTS,
      'loadAllProducts'
    );
  } catch (err) {
    return fallbackOrThrow(err, () => STATIC_PRODUCTS, 'loadAllProducts');
  }
}

export async function loadProductsByCollection(
  collectionKey: string
): Promise<FEProduct[]> {
  // Special case: 'all' is not a Shopify collection handle. Delegate to the
  // flat product list so we don't blindly issue `collection(handle: "all")`
  // and silently return empty. NOTE: the only thing preventing recursion is
  // that `loadAllProducts` does NOT call back into this function — keep it
  // that way; if a future refactor breaks the invariant, add an explicit guard.
  if (collectionKey === 'all') return loadAllProducts();

  try {
    const collection = await fetchCollectionByHandle(collectionKey, { first: 100 });
    if (collection && collection.products.nodes.length > 0) {
      return collection.products.nodes.map(toFEProduct);
    }
    return fallbackOrThrow(
      new Error(`Shopify collection "${collectionKey}" empty`),
      () => STATIC_PRODUCTS.filter((p) => p.collectionKey === collectionKey),
      'loadProductsByCollection'
    );
  } catch (err) {
    return fallbackOrThrow(
      err,
      () => STATIC_PRODUCTS.filter((p) => p.collectionKey === collectionKey),
      'loadProductsByCollection'
    );
  }
}

export async function loadProductByHandle(
  handle: string
): Promise<FEProduct | undefined> {
  try {
    const product = await fetchProductByHandle(handle);
    if (product) return toFEProduct(product);
    // Shopify said no such product. Only fall back to static in dev/stub.
    if (shouldUseStaticFallback()) return STATIC_BY_ID.get(handle);
    return undefined;
  } catch (err) {
    if (shouldUseStaticFallback()) {
      logger.warn(
        { err, handle },
        'catalog-adapter: loadProductByHandle Shopify failed, using static seed'
      );
      return STATIC_BY_ID.get(handle);
    }
    throw err instanceof Error ? err : new Error('loadProductByHandle');
  }
}

export async function loadSignatureProducts(): Promise<FEProduct[]> {
  try {
    const products = await fetchProducts({
      first: 6,
      query: 'tag:signature',
      sortKey: 'BEST_SELLING',
    });
    if (products.length > 0) return products.map(toFEProduct);
    return fallbackOrThrow(
      new Error('Shopify returned no signature products'),
      () =>
        HOME_SIGNATURE_IDS.map((id) => STATIC_BY_ID.get(id)).filter(
          (p): p is FEProduct => Boolean(p)
        ),
      'loadSignatureProducts'
    );
  } catch (err) {
    return fallbackOrThrow(
      err,
      () =>
        HOME_SIGNATURE_IDS.map((id) => STATIC_BY_ID.get(id)).filter(
          (p): p is FEProduct => Boolean(p)
        ),
      'loadSignatureProducts'
    );
  }
}

export async function loadRelatedFor(handle: string): Promise<FEProduct[]> {
  const product = await loadProductByHandle(handle);
  if (!product) return [];
  if (product.related && product.related.length > 0) {
    return product.related
      .map((id) => STATIC_BY_ID.get(id))
      .filter((p): p is FEProduct => Boolean(p));
  }
  // Fall back to other products in the same collection (max 4).
  try {
    const collection = await fetchCollectionByHandle(product.collectionKey, {
      first: 5,
    });
    if (collection) {
      return collection.products.nodes
        .map(toFEProduct)
        .filter((p) => p.id !== handle)
        .slice(0, 4);
    }
  } catch (err) {
    if (!shouldUseStaticFallback()) throw err;
    logger.warn({ err, handle }, 'catalog-adapter: loadRelatedFor Shopify failed');
  }
  return STATIC_PRODUCTS.filter(
    (p) => p.collectionKey === product.collectionKey && p.id !== handle
  ).slice(0, 4);
}
