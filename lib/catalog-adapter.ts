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
import { readCms } from '@/lib/cms/store';
import { cmsToFE } from '@/lib/cms/to-fe';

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

// ---------------------------------------------------------------------------
// Admin-created products (custom /admin panel). These are merged on top of the
// catalog so they appear on the site immediately, taking precedence by handle.
// ---------------------------------------------------------------------------

async function cmsProducts(): Promise<FEProduct[]> {
  try {
    const data = await readCms();
    return data.products.map(cmsToFE);
  } catch {
    return [];
  }
}

/** Merge CMS products into a base list; CMS entries win on duplicate id. */
function mergeCms(base: FEProduct[], cms: FEProduct[]): FEProduct[] {
  if (cms.length === 0) return base;
  const cmsIds = new Set(cms.map((p) => p.id));
  return [...cms, ...base.filter((p) => !cmsIds.has(p.id))];
}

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
  const cms = await cmsProducts();
  try {
    const products = await fetchProducts({
      first: 100,
      sortKey: 'BEST_SELLING',
      buyerIp: ctx.buyerIp,
    });
    if (products.length > 0) return mergeCms(products.map(toFEProduct), cms);
    return mergeCms(
      fallbackOrThrow(
        new Error('Shopify returned zero products'),
        () => STATIC_FE,
        'loadAllProducts'
      ),
      cms
    );
  } catch (err) {
    return mergeCms(fallbackOrThrow(err, () => STATIC_FE, 'loadAllProducts'), cms);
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

  const cms = (await cmsProducts()).filter((p) => p.collectionKey === collectionKey);
  try {
    const collection = await fetchCollectionByHandle(collectionKey, {
      first: 100,
      buyerIp: ctx.buyerIp,
    });
    if (collection && collection.products.nodes.length > 0) {
      return mergeCms(collection.products.nodes.map(toFEProduct), cms);
    }
    return mergeCms(
      fallbackOrThrow(
        new Error(`Shopify collection "${collectionKey}" empty`),
        () => STATIC_FE.filter((p) => p.collectionKey === collectionKey),
        'loadProductsByCollection'
      ),
      cms
    );
  } catch (err) {
    return mergeCms(
      fallbackOrThrow(
        err,
        () => STATIC_FE.filter((p) => p.collectionKey === collectionKey),
        'loadProductsByCollection'
      ),
      cms
    );
  }
}

export async function loadProductByHandle(
  handle: string,
  ctx: CatalogRequestContext = {}
): Promise<FEProduct | undefined> {
  // Admin-created products take precedence and short-circuit Shopify.
  const cms = await cmsProducts();
  const cmsHit = cms.find((p) => p.id === handle);
  if (cmsHit) return cmsHit;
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
  // Admin products flagged "signature" lead the grid; pad up to 6 with catalog.
  const cmsAll = await readCms().catch(() => null);
  const cmsSig = (cmsAll?.products ?? [])
    .filter((p) => p.signature)
    .map(cmsToFE);
  const pad = (base: FEProduct[]) => mergeCms(base, cmsSig).slice(0, 6);
  try {
    const products = await fetchProducts({
      first: 6,
      query: 'tag:signature',
      sortKey: 'BEST_SELLING',
      buyerIp: ctx.buyerIp,
    });
    if (products.length > 0) return pad(products.map(toFEProduct));
    return pad(
      fallbackOrThrow(
        new Error('Shopify returned no signature products'),
        () =>
          HOME_SIGNATURE_IDS.map((id) => STATIC_BY_ID.get(id)).filter(
            (p): p is FEProduct => Boolean(p)
          ),
        'loadSignatureProducts'
      )
    );
  } catch (err) {
    return pad(
      fallbackOrThrow(
        err,
        () =>
          HOME_SIGNATURE_IDS.map((id) => STATIC_BY_ID.get(id)).filter(
            (p): p is FEProduct => Boolean(p)
          ),
        'loadSignatureProducts'
      )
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
    const cmsById = new Map((await cmsProducts()).map((p) => [p.id, p]));
    return product.related
      .map((id) => cmsById.get(id) ?? STATIC_BY_ID.get(id))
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
