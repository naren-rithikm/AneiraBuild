'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import ProductCard from './ProductCard';
import { filterProducts } from '@/lib/shop/filter';
import { jewelleryTypeSlug, tagSlug } from '@/lib/shop/slugs';
import type { FEProduct } from '@/lib/catalog-types';

export type ShopFilter = { key: string; label: string };

/**
 * URL-bound filter state read via window.location (NOT useSearchParams).
 * useSearchParams would force a Suspense boundary which bails the entire
 * shop page to client-only render — that breaks SSR/SEO. We instead let
 * the SSR show all products unfiltered, then read the URL on mount and
 * apply filters in-browser. Mutations push to history without a navigation.
 *
 * Audit S10: dropped `sort` field — Sort UI was removed in df9be6d.
 *
 * Audit S5: tag/type chips on `/shop` (filter === 'all') now toggle
 * URL params + in-page state instead of forcing a full RSC navigation.
 * On `/shop/<collection>` they remain Links (full nav) because the
 * underlying product list is collection-scoped server-side.
 */
type FilterState = {
  minPrice: number;
  maxPrice: number;
  inStock: boolean;
  /** Tag slugs picked via the in-page chip row. Multi-select. */
  tagSlugs: string[];
  /** Jewellery-type slugs picked via the in-page chip row. Multi-select. */
  typeSlugs: string[];
};

function csv(s: string | null): string[] {
  if (!s) return [];
  return s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

function readFiltersFromUrl(): FilterState {
  if (typeof window === 'undefined') {
    return { minPrice: 0, maxPrice: 0, inStock: false, tagSlugs: [], typeSlugs: [] };
  }
  const p = new URLSearchParams(window.location.search);
  return {
    minPrice: Number(p.get('minPrice')) || 0,
    maxPrice: Number(p.get('maxPrice')) || 0,
    inStock: p.get('inStock') === '1',
    tagSlugs: csv(p.get('tags')),
    typeSlugs: csv(p.get('types')),
  };
}

function chipKind(key: string): 'tag' | 'type' | 'collection' {
  if (key.startsWith('tag-')) return 'tag';
  if (key.startsWith('type-')) return 'type';
  return 'collection';
}

function chipSlug(key: string, kind: 'tag' | 'type'): string {
  return key.slice(kind === 'tag' ? 'tag-'.length : 'type-'.length);
}

export default function ShopView({
  filter,
  products,
  filters,
  title
}: {
  filter: string;
  products: FEProduct[];
  /** Collection chips, sourced live from Shopify. Always led by "All". */
  filters: ShopFilter[];
  /** Heading for the current view (collection title, or "All Pieces"). */
  title: string;
}) {
  const router = useRouter();
  const [state, setFilters] = useState<FilterState>(() => readFiltersFromUrl());
  const { minPrice, maxPrice, inStock, tagSlugs, typeSlugs } = state;

  // Audit S5 — chip in-page behaviour only applies when we're on the
  // unfiltered shop. On /shop/<collection> the product list is
  // server-scoped, so a tag/type chip click still needs full nav.
  const isUnfilteredShop = filter === 'all';

  // Re-sync from URL on mount (covers back/forward nav).
  useEffect(() => {
    setFilters(readFiltersFromUrl());
    const onPop = () => setFilters(readFiltersFromUrl());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    const url = qs ? `?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', url);
    setFilters(readFiltersFromUrl());
  };

  const toggleInList = (
    paramKey: 'tags' | 'types',
    current: string[],
    slug: string
  ) => {
    const next = current.includes(slug)
      ? current.filter((x) => x !== slug)
      : [...current, slug];
    updateParams({ [paramKey]: next.length ? next.join(',') : null });
  };

  // Apply price + stock first via the existing pure filter; then layer
  // the in-page tag / type filters on top. Tag/type only apply on
  // /shop — on /shop/<collection> the URL params are ignored to avoid
  // double-filtering against an already-scoped product list.
  const filtered = useMemo(() => {
    const base = filterProducts(products, {
      minPrice,
      maxPrice,
      inStockOnly: inStock,
    });
    if (!isUnfilteredShop) return base;
    let out = base;
    if (tagSlugs.length) {
      out = out.filter((p) =>
        (p.tags ?? []).some((t) => tagSlugs.includes(tagSlug(t)))
      );
    }
    if (typeSlugs.length) {
      out = out.filter((p) =>
        p.jewelleryType && typeSlugs.includes(jewelleryTypeSlug(p.jewelleryType))
      );
    }
    return out;
  }, [products, minPrice, maxPrice, inStock, tagSlugs, typeSlugs, isUnfilteredShop]);

  // Quick-pick price band detection — used to highlight the active button.
  const priceBand =
    minPrice === 0 && maxPrice === 25000
      ? 'under-25'
      : minPrice === 25000 && maxPrice === 50000
        ? '25-50'
        : minPrice === 50000 && maxPrice === 0
          ? 'over-50'
          : minPrice === 0 && maxPrice === 0
            ? 'all'
            : 'custom';

  // Audit S9 — group chips by kind so the row has visual hierarchy on
  // mobile (Collections / Tags / Types), and each row scrolls
  // horizontally with snap on small viewports instead of wrapping into
  // 3-4 ragged lines.
  const groups = useMemo(() => {
    const collection: ShopFilter[] = [];
    const tag: ShopFilter[] = [];
    const type: ShopFilter[] = [];
    for (const f of filters) {
      const kind = chipKind(f.key);
      if (kind === 'tag') tag.push(f);
      else if (kind === 'type') type.push(f);
      else collection.push(f);
    }
    return { collection, tag, type };
  }, [filters]);

  // Active-state predicate per chip.
  const isChipActive = (f: ShopFilter): boolean => {
    const kind = chipKind(f.key);
    if (kind === 'collection') return filter === f.key;
    if (!isUnfilteredShop) return false;
    if (kind === 'tag') return tagSlugs.includes(chipSlug(f.key, 'tag'));
    return typeSlugs.includes(chipSlug(f.key, 'type'));
  };

  const renderChip = (f: ShopFilter) => {
    const kind = chipKind(f.key);
    const active = isChipActive(f);
    const className = 'filter-chip' + (active ? ' active' : '');

    // Collection chips always navigate. So do tag/type chips when the
    // user is on a scoped shop page — the product set is server-side.
    if (kind === 'collection' || !isUnfilteredShop) {
      return (
        <Link
          key={f.key}
          href={f.key === 'all' ? '/shop' : '/shop/' + f.key}
          className={className}
        >
          {f.label}
        </Link>
      );
    }

    // In-page filter on /shop.
    return (
      <button
        key={f.key}
        type="button"
        className={className}
        aria-pressed={active}
        onClick={() => {
          if (kind === 'tag') toggleInList('tags', tagSlugs, chipSlug(f.key, 'tag'));
          else toggleInList('types', typeSlugs, chipSlug(f.key, 'type'));
        }}
      >
        {f.label}
      </button>
    );
  };

  return (
    <div id="view-shop" className="view">
      <button
        className="back-link"
        onClick={() => {
          // Audit F1 — was a hard reload to '/'. Use the browser
          // history when we have it (PDP → Shop → Back returns to PDP),
          // fall back to '/' on a cold load. Soft nav preserves
          // scroll + state and avoids a full document reparse.
          if (typeof window !== 'undefined' && window.history.length > 1) {
            router.back();
          } else {
            router.push('/');
          }
        }}
        aria-label="Back"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <path
            d="M9 2 4 7l5 5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>Back</span>
      </button>
      <section className="shop-hero">
        <span className="label">The Collection</span>
        <h1>{title}</h1>
        <div className="count">
          {filtered.length} {filtered.length === 1 ? 'piece' : 'pieces'}
        </div>
      </section>

      <div className="shop-toolbar">
        {groups.collection.length > 0 && (
          <div className="filter-group" aria-label="Collections">
            <div className="filter-group-label">Collections</div>
            <div className="filter-chips">
              {groups.collection.map(renderChip)}
            </div>
          </div>
        )}
        {groups.type.length > 0 && (
          <div className="filter-group" aria-label="Jewellery types">
            <div className="filter-group-label">Types</div>
            <div className="filter-chips">
              {groups.type.map(renderChip)}
            </div>
          </div>
        )}
        {groups.tag.length > 0 && (
          <div className="filter-group" aria-label="Tags">
            <div className="filter-group-label">Tags</div>
            <div className="filter-chips">
              {groups.tag.map(renderChip)}
            </div>
          </div>
        )}
      </div>

      <div className="shop-wrap shop-layout">
        <aside className="shop-sidebar reveal" aria-label="Filters">
          <h2 className="shop-sidebar-title">Refine</h2>
          <div className="shop-filter-group">
            <h3>Price</h3>
            <div className="shop-filter-buttons">
              <button
                type="button"
                className={
                  'shop-filter-btn' + (priceBand === 'under-25' ? ' active' : '')
                }
                aria-pressed={priceBand === 'under-25'}
                onClick={() =>
                  updateParams({ minPrice: null, maxPrice: '25000' })
                }
              >
                Under ₹25,000
              </button>
              <button
                type="button"
                className={
                  'shop-filter-btn' + (priceBand === '25-50' ? ' active' : '')
                }
                aria-pressed={priceBand === '25-50'}
                onClick={() =>
                  updateParams({ minPrice: '25000', maxPrice: '50000' })
                }
              >
                ₹25,000 – ₹50,000
              </button>
              <button
                type="button"
                className={
                  'shop-filter-btn' + (priceBand === 'over-50' ? ' active' : '')
                }
                aria-pressed={priceBand === 'over-50'}
                onClick={() =>
                  updateParams({ minPrice: '50000', maxPrice: null })
                }
              >
                Over ₹50,000
              </button>
              <button
                type="button"
                className={
                  'shop-filter-btn' + (priceBand === 'all' ? ' active' : '')
                }
                aria-pressed={priceBand === 'all'}
                onClick={() =>
                  updateParams({ minPrice: null, maxPrice: null })
                }
              >
                All prices
              </button>
            </div>
          </div>
          <div className="shop-filter-group">
            <h3>Availability</h3>
            <label className="shop-filter-check">
              <input
                type="checkbox"
                checked={inStock}
                onChange={(e) =>
                  updateParams({ inStock: e.target.checked ? '1' : null })
                }
              />
              <span>In stock only</span>
            </label>
          </div>
        </aside>

        <div className="shop-main">
          <div className="shop-grid">
            {filtered.length === 0 ? (
              <div className="shop-empty" style={{ gridColumn: '1/-1' }}>
                <p>Nothing here yet.</p>
                <Link className="link" href="/shop">
                  View All Pieces →
                </Link>
              </div>
            ) : (
              filtered.map((p, i) => (
                <ProductCard key={p.id} product={p} delay={(i % 4) + 1} />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
