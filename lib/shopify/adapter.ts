import { logger } from '@/lib/logger';
import type { FEOption, FEProduct, FEVariant } from '@/lib/catalog-types';

export type ShopifyMoney = {
  amount: string;
  currencyCode: string;
};

export type ShopifyImage = {
  url: string;
  altText: string | null;
};

export type ShopifyVariant = {
  id: string;
  title: string;
  availableForSale: boolean;
  price: ShopifyMoney;
  /** Optional — the list-path `ProductCardFragment` omits this. PDP path
   * uses `ProductFullFragment` which supplies per-option selections. */
  selectedOptions?: { name: string; value: string }[];
};

export type ShopifyOption = {
  id?: string;
  name: string;
  values: string[];
};

export type ShopifyCollectionRef = {
  handle: string;
  title: string;
};

export type ShopifyMetafield = {
  namespace: string;
  key: string;
  value: string;
  type: string;
};

export type StorefrontProduct = {
  id: string;
  handle: string;
  title: string;
  description: string;
  /** Rich HTML body from Shopify's product description editor. Optional —
   * only the PDP (ProductFullFragment) fetches it; cards omit it. */
  descriptionHtml?: string;
  /** Shopify product tags. Drives the bestseller badge (tag: `bestseller`)
   * and homepage signature feature (tag: `signature`). */
  tags?: string[];
  priceRange: {
    minVariantPrice: ShopifyMoney;
  };
  images: { nodes: ShopifyImage[] };
  collections: { nodes: ShopifyCollectionRef[] };
  /**
   * Optional — the list-path `ProductCardFragment` omits variants for payload
   * reasons (grid only needs price + image). PDP path uses
   * `ProductFullFragment` which supplies them.
   */
  variants?: { nodes: ShopifyVariant[] };
  /**
   * Optional — same reason as `variants`. Card fragment omits metafields.
   */
  metafields?: Array<ShopifyMetafield | null>;
  /**
   * Optional — `ProductFullFragment` supplies the product-level option list
   * (e.g. Size, Metal, Karat). Card fragment omits it.
   */
  options?: ShopifyOption[];
};

/**
 * SINGLE SOURCE OF TRUTH for the storefront-key ⇄ Shopify-handle mapping.
 *
 * The app, routes (`/shop/<key>`) and CMS use the internal keys on the left.
 * This store's actual Shopify collection handles are on the right. If you
 * rename a collection handle in Shopify, change it here only — nothing else
 * in the app needs to know the real handle.
 */
export const KEY_TO_SHOPIFY_HANDLE: Record<FEProduct['collectionKey'], string> = {
  'everyday-gold': 'everyday-gold',
  'bridal-gold': 'bridal-lightweight',
  'lab-diamond': 'lab-grown-diamonds',
  silver: '92-5-silver',
};

const COLLECTION_HANDLE_TO_KEY: Record<string, FEProduct['collectionKey']> =
  Object.fromEntries(
    (
      Object.entries(KEY_TO_SHOPIFY_HANDLE) as [FEProduct['collectionKey'], string][]
    ).map(([key, handle]) => [handle, key])
  ) as Record<string, FEProduct['collectionKey']>;

function resolveCollection(nodes: ShopifyCollectionRef[]): {
  collection: string;
  collectionKey: FEProduct['collectionKey'];
} {
  if (nodes.length === 0) {
    return { collection: 'Collection', collectionKey: 'everyday-gold' };
  }
  const primary = nodes[0];
  const key = COLLECTION_HANDLE_TO_KEY[primary.handle] ?? 'everyday-gold';
  return { collection: primary.title, collectionKey: key };
}

function resolveSizes(variants: ShopifyVariant[]): string[] | undefined {
  if (variants.length <= 1) return undefined;
  return variants.map((v) => v.title);
}

function parseSpecsMetafield(
  metafields: Array<ShopifyMetafield | null>,
  handle: string
): FEProduct['specs'] {
  const node = metafields.find(
    (m): m is ShopifyMetafield => m !== null && m.key === 'specs'
  );
  if (!node) return [];
  try {
    const parsed = JSON.parse(node.value);
    if (!Array.isArray(parsed)) {
      logger.warn(
        { handle, namespace: node.namespace, key: node.key },
        'adapter: specs metafield is not a JSON array — rendering empty specs'
      );
      return [];
    }
    return parsed.filter(
      (s): s is { label: string; value: string } =>
        s != null &&
        typeof s === 'object' &&
        typeof s.label === 'string' &&
        typeof s.value === 'string'
    );
  } catch (err) {
    logger.warn(
      { handle, namespace: node.namespace, key: node.key, err },
      'adapter: specs metafield is not valid JSON — rendering empty specs'
    );
    return [];
  }
}

function mapVariants(variants: ShopifyVariant[]): FEVariant[] {
  return variants.map((v) => ({
    id: v.id,
    title: v.title,
    available: v.availableForSale,
    price: v.price ? Number(v.price.amount) : undefined,
    selectedOptions: v.selectedOptions ?? [],
  }));
}

export function toFEProduct(p: StorefrontProduct): FEProduct {
  const { collection, collectionKey } = resolveCollection(p.collections.nodes);
  const variantNodes = p.variants?.nodes ?? [];
  const metafieldNodes = p.metafields ?? [];
  const variants = mapVariants(variantNodes);
  const defaultVariantId = variants[0]?.id ?? `stub:${p.handle}`;
  // Shopify gives every single-variant product a synthetic option named
  // "Title" with the single value "Default Title". It's not a real choice, so
  // drop it — otherwise the PDP renders a useless "Default Title" picker.
  const options: FEOption[] = (p.options ?? [])
    .filter(
      (o) =>
        !(
          o.name === 'Title' &&
          o.values.length === 1 &&
          o.values[0] === 'Default Title'
        )
    )
    .map((o) => ({ name: o.name, values: o.values }));
  const tags = (p.tags ?? []).map((t) => t.toLowerCase());
  return {
    id: p.handle,
    name: p.title,
    collection,
    collectionKey,
    price: Number(p.priceRange.minVariantPrice.amount),
    images: p.images.nodes.map((i) => i.url),
    description: p.description,
    descriptionHtml: p.descriptionHtml,
    specs: parseSpecsMetafield(metafieldNodes, p.handle),
    sizes: resolveSizes(variantNodes),
    variants,
    defaultVariantId,
    options,
    // A product is a "bestseller" when tagged `bestseller` in Shopify Admin.
    bestseller: tags.includes('bestseller'),
    rawMetafields: metafieldNodes,
  };
}
