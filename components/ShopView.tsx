'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import ProductCard from './ProductCard';
import { COLLECTION_LABELS, FILTERS } from '@/lib/products';
import { filterProducts, type SortKey } from '@/lib/shop/filter';
import type { FEProduct } from '@/lib/catalog-types';

export default function ShopView({
  filter,
  products
}: {
  filter: string;
  products: FEProduct[];
}) {
  const router = useRouter();
  const params = useSearchParams();

  // URL-bound filter state. Reading from useSearchParams keeps SSR and CSR
  // in sync; mutations go through router.replace with scroll: false so the
  // page doesn't jump on each chip click.
  const minPrice = Number(params?.get('minPrice') ?? 0) || 0;
  const maxPrice = Number(params?.get('maxPrice') ?? 0) || 0;
  const inStock = params?.get('inStock') === '1';
  const sort = ((params?.get('sort') as SortKey) ?? 'featured') as SortKey;

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params?.toString() ?? '');
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    const url = qs ? `?${qs}` : window.location.pathname;
    router.replace(url, { scroll: false });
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

  const title = COLLECTION_LABELS[filter] ?? 'All Pieces';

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
        onClick={() => router.push('/')}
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
          {FILTERS.map((f) => (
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
