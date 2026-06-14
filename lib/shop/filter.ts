import type { FEProduct } from '@/lib/catalog-types';

export type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'newest';

export type FilterOpts = {
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  sort?: SortKey;
};

/**
 * Pure, deterministic product filter + sort. Extracted from ShopView so it
 * can be unit-tested without rendering the React tree. Never mutates the
 * input array.
 */
export function filterProducts(
  products: FEProduct[],
  opts: FilterOpts
): FEProduct[] {
  let out = products;
  if (opts.minPrice && opts.minPrice > 0) {
    const min = opts.minPrice;
    out = out.filter((p) => p.price >= min);
  }
  if (opts.maxPrice && opts.maxPrice > 0) {
    const max = opts.maxPrice;
    out = out.filter((p) => p.price <= max);
  }
  if (opts.inStockOnly) {
    out = out.filter((p) => p.variants.some((v) => v.available));
  }
  if (opts.sort === 'price-asc') out = [...out].sort((a, b) => a.price - b.price);
  else if (opts.sort === 'price-desc') out = [...out].sort((a, b) => b.price - a.price);
  return out;
}
