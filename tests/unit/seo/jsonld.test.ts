import { describe, expect, test } from 'vitest';
import {
  absolutize,
  availabilityFromProduct,
  buildBreadcrumbLd,
  buildOrganizationLd,
  buildProductLd,
  dateYmd,
  variantPrices,
} from '@/lib/seo/jsonld';
import type { FEProduct } from '@/lib/catalog-types';

const SITE_URL = 'https://aneira.com';

function product(over: Partial<FEProduct> = {}): FEProduct {
  return {
    id: 'lotus-pendant',
    name: 'Lotus Pendant',
    collection: 'Everyday Gold',
    collectionKey: 'everyday-gold',
    price: 89_610,
    images: ['/images/lotus-1.webp', '/images/lotus-2.webp'],
    description: 'A hand-finished lotus pendant in 22k gold.',
    specs: [],
    variants: [
      {
        id: 'gid://shopify/ProductVariant/1',
        title: 'Default',
        available: true,
      },
    ],
    defaultVariantId: 'gid://shopify/ProductVariant/1',
    ...over,
  };
}

describe('absolutize', () => {
  test('relative path → absolute', () => {
    expect(absolutize('/product/x', SITE_URL)).toBe('https://aneira.com/product/x');
  });
  test('already absolute https → unchanged', () => {
    expect(absolutize('https://cdn.shopify.com/img.png', SITE_URL)).toBe(
      'https://cdn.shopify.com/img.png'
    );
  });
  test('already absolute http → unchanged', () => {
    expect(absolutize('http://example.com/x', SITE_URL)).toBe('http://example.com/x');
  });
  test('path without leading slash gets one', () => {
    expect(absolutize('images/x.png', SITE_URL)).toBe('https://aneira.com/images/x.png');
  });
  test('trailing slash on siteUrl stripped', () => {
    expect(absolutize('/x', 'https://aneira.com/')).toBe('https://aneira.com/x');
  });
});

describe('dateYmd', () => {
  test('formats as YYYY-MM-DD UTC', () => {
    expect(dateYmd(new Date('2026-06-25T00:00:00.000Z'))).toBe('2026-06-25');
    expect(dateYmd(new Date('2026-01-01T23:30:00.000Z'))).toBe('2026-01-01');
  });
  test('pads single-digit month + day', () => {
    expect(dateYmd(new Date('2026-03-05T12:00:00.000Z'))).toBe('2026-03-05');
  });
});

describe('availabilityFromProduct', () => {
  test('all variants available → InStock', () => {
    const p = product();
    expect(availabilityFromProduct(p)).toBe('https://schema.org/InStock');
  });
  test('all variants unavailable → OutOfStock', () => {
    const p = product({
      variants: [{ id: 'v1', title: 'Default', available: false }],
    });
    expect(availabilityFromProduct(p)).toBe('https://schema.org/OutOfStock');
  });
  test('any available variant → InStock', () => {
    const p = product({
      variants: [
        { id: 'v1', title: 'A', available: false },
        { id: 'v2', title: 'B', available: true },
      ],
    });
    expect(availabilityFromProduct(p)).toBe('https://schema.org/InStock');
  });
});

describe('variantPrices', () => {
  test('falls back to product.price when variant has no override', () => {
    const p = product();
    expect(variantPrices(p)).toEqual([89_610]);
  });
  test('returns distinct variant overrides', () => {
    const p = product({
      variants: [
        { id: 'v1', title: 'S', available: true, price: 75_000 },
        { id: 'v2', title: 'M', available: true, price: 89_610 },
        { id: 'v3', title: 'L', available: true, price: 89_610 }, // duplicate
      ],
    });
    expect(variantPrices(p)).toEqual([75_000, 89_610]);
  });
  test('excludes zero / negative prices', () => {
    const p = product({
      variants: [
        { id: 'v1', title: 'A', available: true, price: 0 },
        { id: 'v2', title: 'B', available: true, price: -100 },
        { id: 'v3', title: 'C', available: true, price: 50_000 },
      ],
    });
    expect(variantPrices(p)).toEqual([50_000]);
  });
});

describe('buildProductLd — required fields', () => {
  test('happy path — single variant single Offer', () => {
    const ld = buildProductLd({ product: product(), siteUrl: SITE_URL });
    expect(ld).not.toBeNull();
    expect(ld?.['@type']).toBe('Product');
    expect(ld?.name).toBe('Lotus Pendant');
    expect(Array.isArray(ld?.image)).toBe(true);
    expect((ld?.image as string[])[0]).toBe('https://aneira.com/images/lotus-1.webp');
    expect(ld?.brand).toEqual({ '@type': 'Brand', name: 'Aneira' });

    const offers = ld?.offers as Record<string, unknown>;
    expect(offers['@type']).toBe('Offer');
    expect(offers.price).toBe('89610.00');
    expect(offers.priceCurrency).toBe('INR');
    expect(offers.url).toBe('https://aneira.com/product/lotus-pendant');
    expect(offers.availability).toBe('https://schema.org/InStock');
    expect(offers.itemCondition).toBe('https://schema.org/NewCondition');
    expect(typeof offers.priceValidUntil).toBe('string');
    expect(offers.priceValidUntil as string).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('multi-variant pricing → AggregateOffer (low / high)', () => {
    const ld = buildProductLd({
      product: product({
        price: 89_610, // fallback
        variants: [
          { id: 'v1', title: 'S', available: true, price: 75_000 },
          { id: 'v2', title: 'M', available: true, price: 89_610 },
          { id: 'v3', title: 'L', available: true, price: 115_000 },
        ],
      }),
      siteUrl: SITE_URL,
    });
    const offers = ld?.offers as Record<string, unknown>;
    expect(offers['@type']).toBe('AggregateOffer');
    expect(offers.lowPrice).toBe('75000.00');
    expect(offers.highPrice).toBe('115000.00');
    expect(offers.offerCount).toBe(3);
  });

  test('OutOfStock when no variant available', () => {
    const p = product({
      variants: [{ id: 'v1', title: 'Default', available: false }],
    });
    const ld = buildProductLd({ product: p, siteUrl: SITE_URL });
    const offers = ld?.offers as Record<string, unknown>;
    expect(offers.availability).toBe('https://schema.org/OutOfStock');
  });
});

describe('buildProductLd — safety guards (prevents Search Console errors)', () => {
  test('returns null when price is zero (Google requires > 0)', () => {
    const ld = buildProductLd({
      product: product({ price: 0 }),
      siteUrl: SITE_URL,
    });
    expect(ld).toBeNull();
  });

  test('returns null when price is negative', () => {
    const ld = buildProductLd({
      product: product({ price: -1 }),
      siteUrl: SITE_URL,
    });
    expect(ld).toBeNull();
  });

  test('returns null when price is NaN', () => {
    const ld = buildProductLd({
      product: product({ price: NaN }),
      siteUrl: SITE_URL,
    });
    expect(ld).toBeNull();
  });

  test('returns null when image list is empty (Google requires at least one)', () => {
    const ld = buildProductLd({
      product: product({ images: [] }),
      siteUrl: SITE_URL,
    });
    expect(ld).toBeNull();
  });

  test('absolutizes all images even when Shopify CDN provides absolute URLs', () => {
    const ld = buildProductLd({
      product: product({
        images: ['https://cdn.shopify.com/x.png', '/local/y.webp'],
      }),
      siteUrl: SITE_URL,
    });
    expect(ld?.image).toEqual([
      'https://cdn.shopify.com/x.png',
      'https://aneira.com/local/y.webp',
    ]);
  });
});

describe('buildBreadcrumbLd', () => {
  test('absolutizes every item URL', () => {
    const ld = buildBreadcrumbLd(
      [
        { name: 'Shop', url: '/shop' },
        { name: 'Everyday Gold', url: '/shop/everyday-gold' },
        { name: 'Lotus Pendant', url: '/product/lotus-pendant' },
      ],
      SITE_URL
    );
    const items = ld.itemListElement as Array<{ item: string; position: number }>;
    expect(items[0]!.item).toBe('https://aneira.com/shop');
    expect(items[1]!.item).toBe('https://aneira.com/shop/everyday-gold');
    expect(items[2]!.item).toBe('https://aneira.com/product/lotus-pendant');
    expect(items[0]!.position).toBe(1);
    expect(items[2]!.position).toBe(3);
  });
});

describe('buildOrganizationLd — NAP safety', () => {
  test('omits contactPoint when phone is missing (avoids NAP inconsistency)', () => {
    const ld = buildOrganizationLd({ siteUrl: SITE_URL });
    expect(ld.contactPoint).toBeUndefined();
  });

  test('omits contactPoint when phone present but email missing', () => {
    const ld = buildOrganizationLd({
      siteUrl: SITE_URL,
      contact: { phone: '+91 1234567890' },
    });
    expect(ld.contactPoint).toBeUndefined();
  });

  test('emits contactPoint when BOTH phone and email are present', () => {
    const ld = buildOrganizationLd({
      siteUrl: SITE_URL,
      contact: { phone: '+91 1234567890', email: 'real@aneira.com' },
    });
    expect(ld.contactPoint).toEqual({
      '@type': 'ContactPoint',
      telephone: '+91 1234567890',
      email: 'real@aneira.com',
      contactType: 'customer service',
      areaServed: 'IN',
    });
  });

  test('logo URL is absolute', () => {
    const ld = buildOrganizationLd({ siteUrl: SITE_URL });
    expect(ld.logo).toBe('https://aneira.com/icon');
  });
});
