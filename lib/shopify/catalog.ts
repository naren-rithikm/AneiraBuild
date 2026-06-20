/**
 * Storefront-API-backed catalog reads. Returns Shopify shapes; callers map
 * to UI shapes via `lib/shopify/adapter.ts:toFEProduct`.
 */

import 'server-only';
import { shopifyErrorMessage, storefrontRequest } from '@/lib/shopify/client';
import type { StorefrontProduct } from '@/lib/shopify/adapter';
import {
  GetCollectionByHandleQuery,
  GetNodesByIdsQuery,
  GetProductByHandleQuery,
  GetVariantsByIdsQuery,
  ListCollectionsQuery,
  ListProductsQuery,
  MetalRatesQuery,
  PredictiveSearchQuery,
  ShopQuery,
} from '@/lib/shopify/queries';
import type { MetalRates } from '@/lib/jewellery-price';

export type CollectionRef = { handle: string; title: string };

export type WishlistVariantNode = {
  id: string;
  title: string;
  availableForSale: boolean;
  quantityAvailable: number | null;
  price: { amount: string; currencyCode: string };
  image: { url: string; altText: string | null } | null;
  product: { id: string; handle: string; title: string };
  selectedOptions: Array<{ name: string; value: string }>;
};

type ProductsResponse = {
  products: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: StorefrontProduct[];
  };
};

type ProductByHandleResponse = {
  product: StorefrontProduct | null;
};

type CollectionResponse = {
  collection: {
    handle: string;
    title: string;
    description: string;
    image: { url: string; altText: string | null } | null;
    products: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: StorefrontProduct[];
    };
  } | null;
};

type NodesResponse = {
  nodes: Array<StorefrontProduct | null>;
};

type PredictiveSearchResponse = {
  predictiveSearch: {
    products: StorefrontProduct[];
    collections: Array<{ handle: string; title: string }>;
  };
};

const REVALIDATE_PRODUCT = 60;
const REVALIDATE_COLLECTION = 60;

export interface CatalogRequestContext {
  /** Buyer IP for Storefront rate-limit attribution. See StorefrontRequestOptions. */
  buyerIp?: string;
}

export async function fetchShop(ctx: CatalogRequestContext = {}) {
  const { data, errors } = await storefrontRequest<{
    shop: {
      name: string;
      primaryDomain: { host: string; url: string };
      paymentSettings: { currencyCode: string; countryCode: string };
    };
  }>(ShopQuery, { buyerIp: ctx.buyerIp });
  if (errors || !data) throw new Error(shopifyErrorMessage(errors, 'fetchShop'));
  return data.shop;
}

export async function fetchCollections(
  ctx: CatalogRequestContext = {}
): Promise<CollectionRef[]> {
  const { data, errors } = await storefrontRequest<{
    collections: { nodes: CollectionRef[] };
  }>(ListCollectionsQuery, { variables: { first: 50 }, buyerIp: ctx.buyerIp });
  if (errors) throw new Error(shopifyErrorMessage(errors, 'fetchCollections'));
  return data?.collections.nodes ?? [];
}

/**
 * Read the store-wide daily metal/stone rates from the `metal_rates`
 * metaobject. Returns the raw key→₹ map (e.g. { gold_22: 7000, silver: 90,
 * lab_diamond_rate: 12000 }), or null when the entry doesn't exist / isn't
 * Storefront-accessible — in which case the PDP shows the plain Shopify price.
 */
export async function fetchMetalRates(
  ctx: CatalogRequestContext = {}
): Promise<MetalRates | null> {
  const { data, errors } = await storefrontRequest<{
    metaobjects: { nodes: Array<{ fields: Array<{ key: string; value: string }> }> };
  }>(MetalRatesQuery, { buyerIp: ctx.buyerIp });
  if (errors) throw new Error(shopifyErrorMessage(errors, 'fetchMetalRates'));
  const fields = data?.metaobjects.nodes[0]?.fields;
  if (!fields || fields.length === 0) return null;
  const rates: MetalRates = {};
  for (const f of fields) {
    const n = Number(f.value);
    if (Number.isFinite(n)) rates[f.key] = n;
  }
  return Object.keys(rates).length > 0 ? rates : null;
}

export async function fetchProductByHandle(
  handle: string,
  ctx: CatalogRequestContext = {}
): Promise<StorefrontProduct | null> {
  const { data, errors } = await storefrontRequest<ProductByHandleResponse>(
    GetProductByHandleQuery,
    { variables: { handle }, buyerIp: ctx.buyerIp }
  );
  if (errors) throw new Error(shopifyErrorMessage(errors, 'fetchProductByHandle'));
  return data?.product ?? null;
}

export interface ListProductsOptions extends CatalogRequestContext {
  first?: number;
  after?: string | null;
  query?: string;
  sortKey?:
    | 'TITLE'
    | 'PRICE'
    | 'BEST_SELLING'
    | 'CREATED_AT'
    | 'ID'
    | 'PRODUCT_TYPE'
    | 'VENDOR'
    | 'UPDATED_AT'
    | 'RELEVANCE';
  reverse?: boolean;
}

export async function fetchProducts(
  opts: ListProductsOptions = {}
): Promise<StorefrontProduct[]> {
  const { data, errors } = await storefrontRequest<ProductsResponse>(
    ListProductsQuery,
    {
      variables: {
        first: opts.first ?? 100,
        after: opts.after ?? null,
        query: opts.query ?? null,
        sortKey: opts.sortKey ?? 'BEST_SELLING',
        reverse: opts.reverse ?? false,
      },
      buyerIp: opts.buyerIp,
    }
  );
  if (errors) throw new Error(shopifyErrorMessage(errors, 'fetchProducts'));
  return data?.products.nodes ?? [];
}

export interface CollectionOptions extends CatalogRequestContext {
  first?: number;
  sortKey?: 'BEST_SELLING' | 'CREATED' | 'PRICE' | 'TITLE';
  reverse?: boolean;
}

export async function fetchCollectionByHandle(
  handle: string,
  opts: CollectionOptions = {}
) {
  const { data, errors } = await storefrontRequest<CollectionResponse>(
    GetCollectionByHandleQuery,
    {
      variables: {
        handle,
        first: opts.first ?? 100,
        sortKey: opts.sortKey ?? 'BEST_SELLING',
        reverse: opts.reverse ?? false,
      },
      buyerIp: opts.buyerIp,
    }
  );
  if (errors) throw new Error(shopifyErrorMessage(errors, 'fetchCollectionByHandle'));
  return data?.collection ?? null;
}

export async function fetchProductsByIds(
  ids: string[],
  ctx: CatalogRequestContext = {}
): Promise<StorefrontProduct[]> {
  if (ids.length === 0) return [];
  const { data, errors } = await storefrontRequest<NodesResponse>(
    GetNodesByIdsQuery,
    { variables: { ids }, buyerIp: ctx.buyerIp }
  );
  if (errors) throw new Error(shopifyErrorMessage(errors, 'fetchProductsByIds'));
  return (data?.nodes ?? []).filter((n): n is StorefrontProduct => n !== null);
}

export async function fetchVariantsByIds(
  ids: string[],
  ctx: CatalogRequestContext = {}
): Promise<WishlistVariantNode[]> {
  if (ids.length === 0) return [];
  const { data, errors } = await storefrontRequest<{
    nodes: Array<WishlistVariantNode | null>;
  }>(GetVariantsByIdsQuery, { variables: { ids }, buyerIp: ctx.buyerIp });
  if (errors) throw new Error(shopifyErrorMessage(errors, 'fetchVariantsByIds'));
  return (data?.nodes ?? []).filter((n): n is WishlistVariantNode => n !== null);
}

export async function predictiveSearch(
  query: string,
  limit = 6,
  ctx: CatalogRequestContext = {}
) {
  const { data, errors } = await storefrontRequest<PredictiveSearchResponse>(
    PredictiveSearchQuery,
    { variables: { query, limit }, buyerIp: ctx.buyerIp }
  );
  if (errors) throw new Error(shopifyErrorMessage(errors, 'predictiveSearch'));
  return data?.predictiveSearch ?? { products: [], collections: [] };
}

export const CACHE = {
  product: REVALIDATE_PRODUCT,
  collection: REVALIDATE_COLLECTION,
};
