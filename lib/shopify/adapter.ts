import { logger } from '@/lib/logger';
import type { FEProduct, FEVariant } from '@/lib/catalog-types';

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
  priceRange: {
    minVariantPrice: ShopifyMoney;
  };
  images: { nodes: ShopifyImage[] };
  collections: { nodes: ShopifyCollectionRef[] };
  variants: { nodes: ShopifyVariant[] };
  metafields: Array<ShopifyMetafield | null>;
};

const COLLECTION_HANDLE_TO_KEY: Record<string, FEProduct['collectionKey']> = {
  'everyday-gold': 'everyday-gold',
  'bridal-gold': 'bridal-gold',
  'lab-diamond': 'lab-diamond',
  silver: 'silver',
};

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
  }));
}

export function toFEProduct(p: StorefrontProduct): FEProduct {
  const { collection, collectionKey } = resolveCollection(p.collections.nodes);
  const variants = mapVariants(p.variants.nodes);
  const defaultVariantId = variants[0]?.id ?? `stub:${p.handle}`;
  return {
    id: p.handle,
    name: p.title,
    collection,
    collectionKey,
    price: Number(p.priceRange.minVariantPrice.amount),
    images: p.images.nodes.map((i) => i.url),
    description: p.description,
    specs: parseSpecsMetafield(p.metafields, p.handle),
    sizes: resolveSizes(p.variants.nodes),
    variants,
    defaultVariantId,
  };
}
