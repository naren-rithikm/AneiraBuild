/**
 * Catalog adapter — Shopify Storefront API, static fallback in dev only.
 *
 * Public API (preserved from the pre-Shopify version so call sites do not
 * change). Each function accepts an optional `ctx` for request-bound
 * metadata that should NOT participate in cache keys (currently buyerIp).
 *
 *   loadAllProducts(ctx?)                       → FEProduct[]
 *   loadProductsByCollection(collectionKey, ctx?) → FEProduct[]
 *   loadProductByHandle(handle, ctx?)           → FEProduct | undefined
 *   loadSignatureProducts(ctx?)                 → FEProduct[]
 *   loadRelatedFor(handle, ctx?)                → FEProduct[]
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
  type CatalogRequestContext,
} from '@/lib/shopify/catalog';
import type { FEProduct, FEVariant } from '@/lib/catalog-types';
import type { Product as StaticProduct } from './products';

export type { FEProduct } from '@/lib/catalog-types';
export type { CatalogRequestContext } from '@/lib/shopify/catalog';
export { COLLECTION_LABELS, FILTERS, HOME_SIGNATURE_IDS };

/**
 * Synthesise variants for static-seed products. Cart actions reject `stub:`
 * GIDs by construction (GID regex won't match), so dev-mode addToCart fails
 * fast with a typed error instead of hitting Shopify.
 */
function staticVariants(p: StaticProduct): FEVariant[] {
  const titles = p.sizes && p.sizes.length > 0 ? p.sizes : ['Default Title'];
  return titles.map((title, i) => ({
    id: `stub:${p.id}:${i}`,
    title,
    available: true,
    price: p.price,
  }));
}

function staticToFE(p: StaticProduct): FEProduct {
  const variants = staticVariants(p);
  return { ...p, variants, defaultVariantId: variants[0].id };
}

const STATIC_BY_ID = new Map(STATIC_PRODUCTS.map((p) => [p.id, staticToFE(p)]));
const STATIC_FE: FEProduct[] = STATIC_PRODUCTS.map(staticToFE);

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

export async function loadAllProducts(
  ctx: CatalogRequestContext = {}
): Promise<FEProduct[]> {
  try {
    const products = await fetchProducts({
      first: 100,
      sortKey: 'BEST_SELLING',
      buyerIp: ctx.buyerIp,
    });
    if (products.length > 0) return products.map(toFEProduct);
    return fallbackOrThrow(
      new Error('Shopify returned zero products'),
      () => STATIC_FE,
      'loadAllProducts'
    );
  } catch (err) {
    return fallbackOrThrow(err, () => STATIC_FE, 'loadAllProducts');
  }
}

export async function loadProductsByCollection(
  collectionKey: string,
  ctx: CatalogRequestContext = {}
): Promise<FEProduct[]> {
  // Special case: 'all' is not a Shopify collection handle. Delegate to the
  // flat product list so we don't blindly issue `collection(handle: "all")`
  // and silently return empty. NOTE: the only thing preventing recursion is
  // that `loadAllProducts` does NOT call back into this function — keep it
  // that way; if a future refactor breaks the invariant, add an explicit guard.
  if (collectionKey === 'all') return loadAllProducts(ctx);

  try {
    const collection = await fetchCollectionByHandle(collectionKey, {
      first: 100,
      buyerIp: ctx.buyerIp,
    });
    if (collection && collection.products.nodes.length > 0) {
      return collection.products.nodes.map(toFEProduct);
    }
    return fallbackOrThrow(
      new Error(`Shopify collection "${collectionKey}" empty`),
      () => STATIC_FE.filter((p) => p.collectionKey === collectionKey),
      'loadProductsByCollection'
    );
  } catch (err) {
    return fallbackOrThrow(
      err,
      () => STATIC_FE.filter((p) => p.collectionKey === collectionKey),
      'loadProductsByCollection'
    );
  }
}

export async function loadProductByHandle(
  handle: string,
  ctx: CatalogRequestContext = {}
): Promise<FEProduct | undefined> {
  try {
    const product = await fetchProductByHandle(handle, ctx);
    if (product) return toFEProduct(product);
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

export async function loadSignatureProducts(
  ctx: CatalogRequestContext = {}
): Promise<FEProduct[]> {
  try {
    const products = await fetchProducts({
      first: 6,
      query: 'tag:signature',
      sortKey: 'BEST_SELLING',
      buyerIp: ctx.buyerIp,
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

export async function loadRelatedFor(
  handle: string,
  ctx: CatalogRequestContext = {}
): Promise<FEProduct[]> {
  const product = await loadProductByHandle(handle, ctx);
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
      buyerIp: ctx.buyerIp,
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
  return STATIC_FE.filter(
    (p) => p.collectionKey === product.collectionKey && p.id !== handle
  ).slice(0, 4);
}
