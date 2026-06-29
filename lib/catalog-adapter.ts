/**
 * Catalog adapter — Shopify Storefront API ONLY. No static/mock fallback.
 *
 * Public API (preserved from the pre-Shopify version so call sites do not
 * change). Each function accepts an optional `ctx` for request-bound
 * metadata that should NOT participate in cache keys (currently buyerIp).
 *
 *   loadAllProducts(ctx?)                         → FEProduct[]
 *   loadProductsByCollection(collectionKey, ctx?) → FEProduct[]
 *   loadProductByHandle(handle, ctx?)             → FEProduct | undefined
 *   loadSignatureProducts(ctx?)                   → FEProduct[]
 *   loadRelatedFor(handle, ctx?)                  → FEProduct[]
 *
 * Behaviour:
 *   - Sources every product from the Shopify Storefront API via
 *     `lib/shopify/catalog`, mapped with `toFEProduct`.
 *   - Admin-created products from the custom CMS (`lib/cms/store`) are merged
 *     on top — these are real operator content, not mock data, and the list
 *     is empty unless the admin panel has been used.
 *   - There is NO static seed: if Shopify returns nothing or errors, the
 *     affected call resolves to an empty result (logged) rather than serving
 *     placeholder products. The site therefore shows ONLY real Shopify (and
 *     admin) products.
 *
 * The internal collection keys (everyday-gold / bridal-gold / lab-diamond /
 * silver) are translated to this store's real Shopify collection handles via
 * `KEY_TO_SHOPIFY_HANDLE` before any collection query.
 */

import { logger } from '@/lib/logger';
import {
  COLLECTION_LABELS,
  FILTERS,
  HOME_SIGNATURE_IDS,
} from './products';
import { toFEProduct, KEY_TO_SHOPIFY_HANDLE } from '@/lib/shopify/adapter';
import {
  fetchCollectionByHandle,
  fetchCollections,
  fetchMetalRates,
  fetchProductByHandle,
  fetchProducts,
  type CatalogRequestContext,
  type CollectionRef,
} from '@/lib/shopify/catalog';
import type { FEProduct } from '@/lib/catalog-types';
import { computeJewelleryPrice, type MetalRates } from '@/lib/jewellery-price';
import { readCms } from '@/lib/cms/store';
import { cmsToFE } from '@/lib/cms/to-fe';

export type { FEProduct } from '@/lib/catalog-types';
export type { CatalogRequestContext } from '@/lib/shopify/catalog';
export type { CollectionRef } from '@/lib/shopify/catalog';
export { COLLECTION_LABELS, FILTERS, HOME_SIGNATURE_IDS };

/**
 * Resolve the Shopify collection handle to query. Legacy internal keys
 * (everyday-gold, bridal-gold, lab-diamond, silver) map via
 * KEY_TO_SHOPIFY_HANDLE; any other value is treated as a real Shopify
 * collection handle — so NEW collections created in Shopify just work.
 */
function shopifyHandleFor(collectionKey: string): string {
  return (
    KEY_TO_SHOPIFY_HANDLE[collectionKey as FEProduct['collectionKey']] ??
    collectionKey
  );
}

/** Shopify collection handles that should never surface as a storefront filter. */
const HIDDEN_COLLECTION_HANDLES = new Set(['frontpage']);

/**
 * The four primary collections, in brand display order. These are the only
 * collections shown as top-level category tabs on /shop — any OTHER Shopify
 * collection (smart collections like "bestseller"/"trending", seasonal
 * edits, …) is intentionally excluded so the category bar stays the four
 * canonical lines. Maps internal keys → real handles via the adapter SoT.
 */
const MAIN_COLLECTION_KEYS: FEProduct['collectionKey'][] = [
  'everyday-gold',
  'bridal-gold',
  'lab-diamond',
  'silver',
];

/**
 * Pick + order the four primary collection chips out of the full Shopify
 * collection list. Returns only the ones that actually exist in the store,
 * in canonical order, preserving each collection's real Shopify title.
 */
export function mainCollectionChips(
  all: { key: string; label: string }[]
): { key: string; label: string }[] {
  return MAIN_COLLECTION_KEYS.map((k) => {
    const handle = KEY_TO_SHOPIFY_HANDLE[k];
    return all.find((c) => c.key === handle);
  }).filter((c): c is { key: string; label: string } => Boolean(c));
}

// ── Jewellery-type collections (ring, chain, necklace…) ───────────────────
// Derived live from each product's `jewelleryType` (Shopify Product type /
// metafield). No Shopify collection needed — adding a product with a new type
// makes a new collection appear on /shop automatically.

// Pure slug helpers live in lib/shop/slugs.ts so client-side components
// (ShopView) can import them without dragging server-only modules into
// the client bundle. Imported here for use inside this module AND
// re-exported for backward compatibility with existing server-side
// callers that still import them off `@/lib/catalog-adapter`.
import {
  jewelleryTypeSlug,
  jewelleryTypeLabel,
  tagLabel,
  tagSlug,
} from '@/lib/shop/slugs';

export { jewelleryTypeSlug, jewelleryTypeLabel, tagLabel, tagSlug };

/** Distinct jewellery-type filter chips. Keys are `type-<slug>` so they never
 * collide with collection handles or tags. */
export function deriveTypeFilters(
  products: FEProduct[]
): { key: string; label: string }[] {
  const bySlug = new Map<string, string>();
  for (const p of products) {
    const t = p.jewelleryType?.trim();
    if (!t) continue;
    const slug = jewelleryTypeSlug(t);
    if (!bySlug.has(slug)) bySlug.set(slug, t);
  }
  return [...bySlug.entries()]
    .map(([slug, type]) => ({ key: `type-${slug}`, label: jewelleryTypeLabel(type) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Drop chips whose label repeats one already shown (case-insensitive),
 * keeping the first — e.g. a "Bestseller" tag after a "bestseller" collection. */
export function dedupeFilters(
  filters: { key: string; label: string }[]
): { key: string; label: string }[] {
  const seen = new Set<string>();
  return filters.filter((f) => {
    const k = f.label.trim().toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Distinct tag filter chips from the catalog. Keys are `tag-<slug>`. */
export function deriveTagFilters(
  products: FEProduct[]
): { key: string; label: string }[] {
  // Map slug → display label. Multiple raw tags collapsing to the same
  // slug share one chip; the first label wins for sort stability.
  const bySlug = new Map<string, string>();
  for (const p of products) {
    for (const t of p.tags ?? []) {
      const v = t.trim();
      if (!v) continue;
      const slug = tagSlug(v);
      if (!slug || bySlug.has(slug)) continue;
      bySlug.set(slug, tagLabel(v));
    }
  }
  return [...bySlug.entries()]
    .map(([slug, label]) => ({ key: `tag-${slug}`, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * All Shopify collections as `{ key, label }` for the /shop filter chips.
 * `key` is the real Shopify handle (used directly in /shop/<key>). Returns []
 * if Shopify is unavailable so the UI degrades to "All" only.
 */
export async function loadCollections(
  ctx: CatalogRequestContext = {}
): Promise<{ key: string; label: string }[]> {
  try {
    const cols: CollectionRef[] = await fetchCollections(ctx);
    return cols
      .filter((c) => !HIDDEN_COLLECTION_HANDLES.has(c.handle))
      .map((c) => ({ key: c.handle, label: c.title }));
  } catch (err) {
    logger.warn({ err }, 'catalog-adapter: loadCollections Shopify failed');
    return [];
  }
}

/**
 * Today's metal/stone rates from the Shopify `metal_rates` metaobject. Returns
 * null on any failure (missing entry, no Storefront access, network) so the
 * PDP degrades to the plain Shopify price instead of erroring.
 */
export async function loadMetalRates(
  ctx: CatalogRequestContext = {}
): Promise<MetalRates | null> {
  try {
    return await fetchMetalRates(ctx);
  } catch (err) {
    logger.warn({ err }, 'catalog-adapter: loadMetalRates Shopify failed');
    return null;
  }
}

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
 * Override each product's display price with its live computed jewellery total
 * (gold + making + stone + GST) when it carries pricing metafields, fetching
 * the metal rates once for the whole list. Products without pricing keep their
 * Shopify price. Used by the grid/card loaders so listings show the same total
 * as the PDP instead of a raw (often ₹0) Shopify price.
 */
/**
 * Drop products that are tracked + out of stock (Shopify native inventory at 0
 * with "stop selling"). Only `availableForSale === false` hides — untracked
 * products (undefined/true) and CMS products always stay. Never filter on the
 * stock COUNT: untracked products report totalInventory 0 too.
 */
function inStockOnly(products: FEProduct[]): FEProduct[] {
  return products.filter((p) => p.availableForSale !== false);
}

async function withComputedPrices(
  products: FEProduct[],
  ctx: CatalogRequestContext
): Promise<FEProduct[]> {
  if (!products.some((p) => p.pricing)) return products;
  const rates = await loadMetalRates(ctx);
  if (!rates) return products;
  return products.map((p) => {
    const breakup = computeJewelleryPrice(p.pricing, rates);
    if (!breakup) return p;
    // Show the live computed total on the card. When a gold/making discount
    // applies, expose the full pre-discount total as compareAtPrice so the
    // card strikes it through (same UI as a Shopify compare-at price).
    return {
      ...p,
      price: breakup.total,
      compareAtPrice:
        breakup.mrpTotal > breakup.total ? breakup.mrpTotal : p.compareAtPrice,
    };
  });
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
    return withComputedPrices(inStockOnly(mergeCms(products.map(toFEProduct), cms)), ctx);
  } catch (err) {
    logger.warn({ err }, 'catalog-adapter: loadAllProducts Shopify failed');
    return cms;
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
    const collection = await fetchCollectionByHandle(
      shopifyHandleFor(collectionKey),
      { first: 100, buyerIp: ctx.buyerIp }
    );
    const nodes = collection?.products.nodes ?? [];
    return withComputedPrices(inStockOnly(mergeCms(nodes.map(toFEProduct), cms)), ctx);
  } catch (err) {
    logger.warn(
      { err, collectionKey },
      'catalog-adapter: loadProductsByCollection Shopify failed'
    );
    return cms;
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
    return product ? toFEProduct(product) : undefined;
  } catch (err) {
    logger.warn(
      { err, handle },
      'catalog-adapter: loadProductByHandle Shopify failed'
    );
    return undefined;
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
    return withComputedPrices(inStockOnly(pad(products.map(toFEProduct))), ctx);
  } catch (err) {
    logger.warn({ err }, 'catalog-adapter: loadSignatureProducts Shopify failed');
    return pad([]);
  }
}

export async function loadRelatedFor(
  handle: string,
  ctx: CatalogRequestContext = {}
): Promise<FEProduct[]> {
  const product = await loadProductByHandle(handle, ctx);
  if (!product) return [];
  // Admin products can pin explicit related ids; resolve those from CMS.
  if (product.related && product.related.length > 0) {
    const cmsById = new Map((await cmsProducts()).map((p) => [p.id, p]));
    return product.related
      .map((id) => cmsById.get(id))
      .filter((p): p is FEProduct => Boolean(p));
  }
  // Otherwise, other products in the same collection (max 4).
  try {
    const collection = await fetchCollectionByHandle(
      shopifyHandleFor(product.collectionKey),
      { first: 5, buyerIp: ctx.buyerIp }
    );
    if (collection) {
      const related = inStockOnly(collection.products.nodes.map(toFEProduct))
        .filter((p) => p.id !== handle)
        .slice(0, 4);
      return withComputedPrices(related, ctx);
    }
  } catch (err) {
    logger.warn({ err, handle }, 'catalog-adapter: loadRelatedFor Shopify failed');
  }
  return [];
}
