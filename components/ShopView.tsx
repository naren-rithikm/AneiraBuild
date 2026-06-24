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
 * Layout:
 *   - The 4 Shopify collections (+ "All") stay as always-visible top tabs
 *     (navigation links — they scope the product set server-side).
 *   - A single "Filter" button expands a panel with the refinements that
 *     apply in-page over the loaded set: Product type, Price, Colour and
 *     Availability.
 */
type FilterState = {
  minPrice: number;
  maxPrice: number;
  inStock: boolean;
  /** Jewellery-type slugs (ring, chain…) picked in the filter panel. */
  typeSlugs: string[];
  /** Shopify tag slugs (signature, custom tags…) picked in the filter panel. */
  tagSlugs: string[];
  /** Colour slugs picked in the filter panel. */
  colourSlugs: string[];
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
    return {
      minPrice: 0,
      maxPrice: 0,
      inStock: false,
      typeSlugs: [],
      tagSlugs: [],
      colourSlugs: [],
    };
  }
  const p = new URLSearchParams(window.location.search);
  return {
    minPrice: Number(p.get('minPrice')) || 0,
    maxPrice: Number(p.get('maxPrice')) || 0,
    inStock: p.get('inStock') === '1',
    typeSlugs: csv(p.get('types')),
    tagSlugs: csv(p.get('tags')),
    colourSlugs: csv(p.get('colours')),
  };
}

export default function ShopView({
  filter,
  products,
  filters,
  title,
  intro = null,
}: {
  filter: string;
  products: FEProduct[];
  /** Combined chip list from the server: "All" + Shopify collections +
   *  `type-*` jewellery types. Split by key-prefix below. */
  filters: ShopFilter[];
  /** Heading for the current view (collection title, or "All Pieces"). */
  title: string;
  /** Optional editorial block rendered between the collection hero and the
   *  tabs/filter (e.g. the Lab-Grown "Same fire. Same forever." feature). */
  intro?: React.ReactNode;
}) {
  const router = useRouter();
  const [state, setFilters] = useState<FilterState>(() => readFiltersFromUrl());
  const [panelOpen, setPanelOpen] = useState(false);
  const { minPrice, maxPrice, inStock, typeSlugs, tagSlugs, colourSlugs } = state;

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
    paramKey: 'types' | 'tags' | 'colours',
    current: string[],
    slug: string
  ) => {
    const next = current.includes(slug)
      ? current.filter((x) => x !== slug)
      : [...current, slug];
    updateParams({ [paramKey]: next.length ? next.join(',') : null });
  };

  // Collection tabs = everything that isn't a type-/tag- chip (includes "All").
  const collectionTabs = useMemo(
    () => filters.filter((f) => !f.key.startsWith('type-') && !f.key.startsWith('tag-')),
    [filters]
  );
  // Jewellery-type + Shopify-tag chips live inside the Filter panel now.
  const typeChips = useMemo(
    () => filters.filter((f) => f.key.startsWith('type-')),
    [filters]
  );
  const tagChips = useMemo(
    () => filters.filter((f) => f.key.startsWith('tag-')),
    [filters]
  );

  // Distinct colours present in the current product set.
  const colours = useMemo(() => {
    const bySlug = new Map<string, { name: string; hex?: string; slug: string }>();
    for (const p of products) {
      const name = p.color?.name?.trim();
      if (!name) continue;
      const slug = tagSlug(name);
      if (!slug || bySlug.has(slug)) continue;
      bySlug.set(slug, { name, hex: p.color?.hex, slug });
    }
    return [...bySlug.values()];
  }, [products]);

  // Price + stock via the shared pure filter, then type + colour facets.
  const filtered = useMemo(() => {
    let out = filterProducts(products, { minPrice, maxPrice, inStockOnly: inStock });
    if (typeSlugs.length) {
      out = out.filter(
        (p) => p.jewelleryType && typeSlugs.includes(jewelleryTypeSlug(p.jewelleryType))
      );
    }
    if (tagSlugs.length) {
      out = out.filter((p) =>
        (p.tags ?? []).some((t) => tagSlugs.includes(tagSlug(t)))
      );
    }
    if (colourSlugs.length) {
      out = out.filter((p) => p.color && colourSlugs.includes(tagSlug(p.color.name)));
    }
    return out;
  }, [products, minPrice, maxPrice, inStock, typeSlugs, tagSlugs, colourSlugs]);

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

  const priceActive = !(minPrice === 0 && maxPrice === 0);
  const activeCount =
    (priceActive ? 1 : 0) +
    (inStock ? 1 : 0) +
    typeSlugs.length +
    tagSlugs.length +
    colourSlugs.length;

  const clearAll = () =>
    updateParams({
      minPrice: null,
      maxPrice: null,
      inStock: null,
      types: null,
      tags: null,
      colours: null,
    });

  return (
    <div id="view-shop" className="view">
      <button
        className="back-link"
        onClick={() => {
          if (typeof window !== 'undefined' && window.history.length > 1) router.back();
          else router.push('/');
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

      {/* Optional editorial intro (e.g. Lab-Grown feature), below the hero. */}
      {intro}

      {/* Always-visible collection tabs. */}
      {collectionTabs.length > 0 && (
        <div className="shop-toolbar">
          <div className="filter-chips">
            {collectionTabs.map((c) => (
              <Link
                key={c.key}
                href={c.key === 'all' ? '/shop' : '/shop/' + c.key}
                className={'filter-chip' + (filter === c.key ? ' active' : '')}
              >
                {c.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="shop-filterbar">
        <button
          type="button"
          className={'shop-filter-toggle' + (panelOpen ? ' open' : '')}
          aria-expanded={panelOpen}
          aria-controls="shop-filter-panel"
          onClick={() => setPanelOpen((o) => !o)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2 4h12M4 8h8M6 12h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span>Filter</span>
          {activeCount > 0 && <span className="shop-filter-count">{activeCount}</span>}
        </button>
        {activeCount > 0 && (
          <button type="button" className="shop-filter-clear" onClick={clearAll}>
            Clear all
          </button>
        )}
      </div>

      {panelOpen && (
        <div className="shop-filter-panel" id="shop-filter-panel">
          {typeChips.length > 0 && (
            <div className="shop-filter-group">
              <h3>Product type</h3>
              <div className="shop-filter-chips">
                {typeChips.map((t) => {
                  const slug = t.key.slice('type-'.length);
                  const active = typeSlugs.includes(slug);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      className={'filter-chip' + (active ? ' active' : '')}
                      aria-pressed={active}
                      onClick={() => toggleInList('types', typeSlugs, slug)}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tagChips.length > 0 && (
            <div className="shop-filter-group">
              <h3>Tags</h3>
              <div className="shop-filter-chips">
                {tagChips.map((t) => {
                  const slug = t.key.slice('tag-'.length);
                  const active = tagSlugs.includes(slug);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      className={'filter-chip' + (active ? ' active' : '')}
                      aria-pressed={active}
                      onClick={() => toggleInList('tags', tagSlugs, slug)}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="shop-filter-group">
            <h3>Price</h3>
            <div className="shop-filter-buttons">
              <button
                type="button"
                className={'shop-filter-btn' + (priceBand === 'under-25' ? ' active' : '')}
                aria-pressed={priceBand === 'under-25'}
                onClick={() => updateParams({ minPrice: null, maxPrice: '25000' })}
              >
                Under ₹25,000
              </button>
              <button
                type="button"
                className={'shop-filter-btn' + (priceBand === '25-50' ? ' active' : '')}
                aria-pressed={priceBand === '25-50'}
                onClick={() => updateParams({ minPrice: '25000', maxPrice: '50000' })}
              >
                ₹25,000 – ₹50,000
              </button>
              <button
                type="button"
                className={'shop-filter-btn' + (priceBand === 'over-50' ? ' active' : '')}
                aria-pressed={priceBand === 'over-50'}
                onClick={() => updateParams({ minPrice: '50000', maxPrice: null })}
              >
                Over ₹50,000
              </button>
              <button
                type="button"
                className={'shop-filter-btn' + (priceBand === 'all' ? ' active' : '')}
                aria-pressed={priceBand === 'all'}
                onClick={() => updateParams({ minPrice: null, maxPrice: null })}
              >
                All prices
              </button>
            </div>
          </div>

          {colours.length > 0 && (
            <div className="shop-filter-group">
              <h3>Colour</h3>
              <div className="shop-filter-colours">
                {colours.map((c) => {
                  const active = colourSlugs.includes(c.slug);
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      className={'shop-colour-chip' + (active ? ' active' : '')}
                      aria-pressed={active}
                      onClick={() => toggleInList('colours', colourSlugs, c.slug)}
                    >
                      {c.hex && (
                        <span
                          className="shop-colour-dot"
                          style={{ background: c.hex }}
                          aria-hidden="true"
                        />
                      )}
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="shop-filter-group">
            <h3>Availability</h3>
            <label className="shop-filter-check">
              <input
                type="checkbox"
                checked={inStock}
                onChange={(e) => updateParams({ inStock: e.target.checked ? '1' : null })}
              />
              <span>In stock only</span>
            </label>
          </div>
        </div>
      )}

      <div className="shop-wrap">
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
