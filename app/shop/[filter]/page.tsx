import { notFound } from 'next/navigation';
import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import {
  loadAllProducts,
  loadProductsByCollection,
  loadCollections,
  deriveTypeFilters,
  jewelleryTypeSlug,
} from '@/lib/catalog-adapter';
import { KEY_TO_SHOPIFY_HANDLE } from '@/lib/shopify/adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import type { CollectionKey } from '@/lib/cms/types';
import { buildBreadcrumbLd } from '@/lib/seo/jsonld';
import { safeJsonLd } from '@/lib/cms/sanitize';
import { env } from '@/lib/env';

const SITE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira-build.vercel.app').replace(
  /\/$/,
  ''
);

// 10s ISR so live metal-rate changes reach card prices within ~10s (matches the
// PDP), while new/edited Shopify products + types still surface automatically.
export const revalidate = 10;

type Params = { filter: string };

// Legacy internal keys the CMS banner targeting understands.
const BANNER_KEYS = new Set<CollectionKey>([
  'everyday-gold',
  'bridal-gold',
  'lab-diamond',
  'silver'
]);

/** Map a legacy internal key to its real Shopify handle; pass through real handles. */
function toHandle(filter: string): string {
  return KEY_TO_SHOPIFY_HANDLE[filter as CollectionKey] ?? filter;
}

export async function generateMetadata({ params }: { params: Params }) {
  const products = await loadAllProducts();
  const typeMatch = deriveTypeFilters(products).find((t) => t.key === params.filter);
  if (typeMatch) {
    return {
      title: `${typeMatch.label} — Aneira`,
      alternates: { canonical: `/shop/${params.filter}` },
    };
  }
  const collections = await loadCollections();
  const match = collections.find((c) => c.key === toHandle(params.filter));
  return {
    title: match ? `${match.label} — Aneira` : 'Collection — Aneira',
    alternates: { canonical: `/shop/${params.filter}` },
  };
}

export default async function ShopFilterPage({ params }: { params: Params }) {
  const ctx = getStaticCatalogCtx();
  const products = await loadAllProducts(ctx);
  const typeFilters = deriveTypeFilters(products);
  const filters = [{ key: 'all', label: 'All' }, ...typeFilters];

  let viewProducts;
  let title: string;
  let bannerKey: CollectionKey | undefined;

  // 1) Jewellery-type collection (ring, chain, necklace…) — the primary grouping.
  const typeMatch = typeFilters.find((t) => t.key === params.filter);
  if (typeMatch) {
    viewProducts = products.filter(
      (p) => p.jewelleryType && jewelleryTypeSlug(p.jewelleryType) === typeMatch.key
    );
    title = typeMatch.label;
  } else {
    // 2) Fall back to a real Shopify collection (e.g. the nav "Lab-Grown" link).
    const collections = await loadCollections(ctx);
    const match = collections.find((c) => c.key === toHandle(params.filter));
    if (!match) notFound();
    viewProducts = await loadProductsByCollection(params.filter, ctx);
    title = match.label;
    bannerKey = BANNER_KEYS.has(params.filter as CollectionKey)
      ? (params.filter as CollectionKey)
      : undefined;
  }

  const breadcrumbLd = buildBreadcrumbLd(
    [
      { name: 'Home', url: '/' },
      { name: 'Shop', url: '/shop' },
      { name: title, url: `/shop/${params.filter}` },
    ],
    SITE_URL
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <BannerSlot slot="plp-top" collectionKey={bannerKey} />
      <ShopView
        filter={params.filter}
        products={viewProducts}
        filters={filters}
        title={title}
      />
    </>
  );
}
