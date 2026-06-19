'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import ProductCard from './ProductCard';
import { filterProducts, type SortKey } from '@/lib/shop/filter';
import type { FEProduct } from '@/lib/catalog-types';

export type ShopFilter = { key: string; label: string };

/**
 * URL-bound filter state read via window.location (NOT useSearchParams).
 * useSearchParams would force a Suspense boundary which bails the entire
 * shop page to client-only render — that breaks SSR/SEO. We instead let
 * the SSR show all products unfiltered, then read the URL on mount and
 * apply filters in-browser. Mutations push to history without a navigation.
 */
type FilterState = {
  minPrice: number;
  maxPrice: number;
  inStock: boolean;
  sort: SortKey;
};

function readFiltersFromUrl(): FilterState {
  if (typeof window === 'undefined') {
    return { minPrice: 0, maxPrice: 0, inStock: false, sort: 'featured' };
  }
  const p = new URLSearchParams(window.location.search);
  return {
    minPrice: Number(p.get('minPrice')) || 0,
    maxPrice: Number(p.get('maxPrice')) || 0,
    inStock: p.get('inStock') === '1',
    sort: (p.get('sort') as SortKey) || 'featured',
  };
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
  const [{ minPrice, maxPrice, inStock, sort }, setFilters] =
    useState<FilterState>(() => readFiltersFromUrl());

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

  const filtered = useMemo(
    () =>
      filterProducts(products, {
        minPrice,
        maxPrice,
        inStockOnly: inStock,
        sort
      }),
    [products, minPrice, maxPrice, inStock, sort]
  );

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
        <div className="filter-chips">
          {filters.map((f) => (
            <Link
              key={f.key}
              href={f.key === 'all' ? '/shop' : '/shop/' + f.key}
              className={'filter-chip' + (filter === f.key ? ' active' : '')}
            >
              {f.label}
            </Link>
          ))}
        </div>
        <div className="sort-wrap">
          <label htmlFor="sort-select">Sort</label>
          <select
            id="sort-select"
            value={sort}
            onChange={(e) =>
              updateParams({
                sort: e.target.value === 'featured' ? null : e.target.value
              })
            }
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price ↑</option>
            <option value="price-desc">Price ↓</option>
            <option value="newest">Newest</option>
          </select>
        </div>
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
