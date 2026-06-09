import type { FEProduct, FEVariant } from '@/lib/catalog-types';
import type { CmsProduct } from './types';

/**
 * Converts an admin-created product to the front-end product shape. Variants
 * are synthetic `cms:` GIDs — they intentionally fail the Shopify GID check,
 * so add-to-cart against an unpublished CMS product fails fast rather than
 * silently hitting Shopify. Once published to Shopify, the real catalog entry
 * (with real variant GIDs) takes over.
 */
export function cmsToFE(p: CmsProduct): FEProduct {
  const titles = p.sizes.length > 0 ? p.sizes : ['Default Title'];
  const variants: FEVariant[] = titles.map((title, i) => ({
    id: `cms:${p.id}:${i}`,
    title,
    available: true,
    price: p.price
  }));
  const images =
    p.coverImage && !p.images.includes(p.coverImage)
      ? [p.coverImage, ...p.images]
      : p.images.length
        ? p.images
        : p.coverImage
          ? [p.coverImage]
          : [];

  return {
    id: p.id,
    name: p.name,
    collection: p.collection,
    collectionKey: p.collectionKey,
    price: p.price,
    images,
    description: p.description,
    specs: p.specs,
    sizes: p.sizes.length ? p.sizes : undefined,
    related: p.related,
    variants,
    defaultVariantId: variants[0].id
  };
}
