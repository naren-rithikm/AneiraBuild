/**
 * Pure schema.org / JSON-LD builders. No IO, no async, no env access —
 * callers pass site URL + product object, builders return plain objects
 * ready for `JSON.stringify` + `<script type="application/ld+json">`.
 *
 * Verified against Google's Merchant Listing structured data requirements
 * (Search Central docs, fetched 2026-06-17):
 *
 *   REQUIRED on Product:        name, image, offers (single Offer OR
 *                               AggregateOffer)
 *   REQUIRED on Offer:          price (> 0), priceCurrency (ISO 4217)
 *   RECOMMENDED:                description, brand.name, sku, gtin/mpn,
 *                               availability, itemCondition, url,
 *                               priceValidUntil (YYYY-MM-DD)
 *
 * Safety properties:
 *   - Returns `null` from `buildProductLd` when price ≤ 0. Emitting
 *     an Offer at zero generates Search Console errors on every such
 *     product (merchant-listing rule: "price greater than zero").
 *   - All URLs are absolutized — relative `/product/x` is invalid in
 *     schema.org JSON-LD when consumed off-site by Google's crawler.
 *   - `availability` follows the actual variant stock state; doesn't
 *     blanket-emit InStock.
 *   - Multi-variant pricing collapses to AggregateOffer (low/high price)
 *     rather than a misleading single Offer with the first variant's
 *     price.
 */

import type { FEProduct } from '@/lib/catalog-types';

export interface ProductLdInput {
  product: FEProduct;
  siteUrl: string; // canonical site URL, no trailing slash
}

interface OrgContactInput {
  phone?: string | null;
  email?: string | null;
}

export interface OrganizationLdInput {
  siteUrl: string;
  contact?: OrgContactInput;
}

// ──────────────────────────────────────────────────────────────────
// helpers
// ──────────────────────────────────────────────────────────────────

export function absolutize(url: string, siteUrl: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = siteUrl.replace(/\/$/, '');
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${base}${path}`;
}

/** YYYY-MM-DD UTC. Google's example uses `2024-11-20` not an ISO timestamp. */
export function dateYmd(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Map variant availability → schema.org ItemAvailability. */
export function availabilityFromProduct(product: FEProduct): string {
  const anyAvailable = product.variants.some((v) => v.available);
  return anyAvailable
    ? 'https://schema.org/InStock'
    : 'https://schema.org/OutOfStock';
}

/** Return the distinct variant prices that are > 0. Falls back to
 *  `product.price` when no variant carries an override. */
export function variantPrices(product: FEProduct): number[] {
  const prices = product.variants
    .map((v) => (typeof v.price === 'number' ? v.price : product.price))
    .filter((p) => Number.isFinite(p) && p > 0);
  return Array.from(new Set(prices));
}

// ──────────────────────────────────────────────────────────────────
// Product
// ──────────────────────────────────────────────────────────────────

export function buildProductLd(input: ProductLdInput): Record<string, unknown> | null {
  const { product: p, siteUrl } = input;

  // Hard guard: Google merchant-listing rule explicitly requires
  // `price > 0`. A product whose pricing metafields haven't been set
  // yet (or whose admin recompute is pending) renders at the seed
  // price 0 — emitting Product schema for it generates a Search
  // Console error per affected URL.
  if (!Number.isFinite(p.price) || p.price <= 0) return null;

  const url = absolutize(`/product/${p.id}`, siteUrl);
  const images = p.images.filter(Boolean).map((img) => absolutize(img, siteUrl));
  if (images.length === 0) return null; // image is REQUIRED

  const prices = variantPrices(p);
  const availability = availabilityFromProduct(p);
  const itemCondition = 'https://schema.org/NewCondition';
  const priceCurrency = 'INR';
  // Today + 23h. Google requires `YYYY-MM-DD` and treats a price as
  // "fresh" when priceValidUntil is in the future. A 1-day window
  // matches our daily-morning recompute cadence.
  const priceValidUntil = dateYmd(new Date(Date.now() + 23 * 3_600_000));

  let offers: Record<string, unknown>;
  if (prices.length > 1) {
    const lowPrice = Math.min(...prices).toFixed(2);
    const highPrice = Math.max(...prices).toFixed(2);
    offers = {
      '@type': 'AggregateOffer',
      url,
      priceCurrency,
      lowPrice,
      highPrice,
      offerCount: prices.length,
      availability,
      itemCondition,
      priceValidUntil,
    };
  } else {
    offers = {
      '@type': 'Offer',
      url,
      priceCurrency,
      price: p.price.toFixed(2),
      availability,
      itemCondition,
      priceValidUntil,
    };
  }

  const node: Record<string, unknown> = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: p.name,
    description: p.description || `${p.collection} — Aneira`,
    image: images,
    sku: p.id,
    brand: { '@type': 'Brand', name: 'Aneira' },
    category: p.collection,
    offers,
  };

  return node;
}

// ──────────────────────────────────────────────────────────────────
// BreadcrumbList
// ──────────────────────────────────────────────────────────────────

export interface BreadcrumbCrumb {
  name: string;
  url: string; // relative ok — absolutized here
}

export function buildBreadcrumbLd(
  crumbs: BreadcrumbCrumb[],
  siteUrl: string
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org/',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: absolutize(c.url, siteUrl),
    })),
  };
}

// ──────────────────────────────────────────────────────────────────
// Organization
// ──────────────────────────────────────────────────────────────────

export function buildOrganizationLd(input: OrganizationLdInput): Record<string, unknown> {
  const node: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Aneira by Lalitha Thanga Maaligai',
    legalName: 'Lalitha Thanga Maaligai',
    url: input.siteUrl,
    logo: absolutize('/icon', input.siteUrl),
    foundingDate: '1986',
    founder: { '@type': 'Person', name: 'Lalitha Aravindan' },
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'No. 11, Adambakkam Main Road',
      addressLocality: 'Chennai',
      postalCode: '600088',
      addressRegion: 'Tamil Nadu',
      addressCountry: 'IN',
    },
    sameAs: [
      'https://instagram.com/aneira.bytm',
      'https://pinterest.com/aneira',
    ],
  };

  // contactPoint is OMITTED when phone or email is unverified. Stub
  // values would hurt local SEO (Google cross-references NAP against
  // Google Business Profile; one wrong number marks the listing as
  // inconsistent and demotes it).
  const phone = input.contact?.phone?.trim();
  const email = input.contact?.email?.trim();
  if (phone && email) {
    node.contactPoint = {
      '@type': 'ContactPoint',
      telephone: phone,
      email,
      contactType: 'customer service',
      areaServed: 'IN',
    };
  }

  return node;
}
