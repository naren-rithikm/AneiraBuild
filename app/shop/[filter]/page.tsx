import { notFound } from 'next/navigation';
import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import { loadProductsByCollection, loadCollections } from '@/lib/catalog-adapter';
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
// PDP), while new/edited Shopify products + collections still surface
// automatically. Renders on-demand (no generateStaticParams) so ANY collection
// created in Shopify is browseable immediately, then edge-cached.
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
  const collections = await loadCollections();
  const handle = toHandle(params.filter);
  const match = collections.find((c) => c.key === handle);
  return {
    title: match ? `${match.label} — Aneira` : 'Collection — Aneira',
    alternates: { canonical: `/shop/${params.filter}` },
  };
}

export default async function ShopFilterPage({ params }: { params: Params }) {
  const ctx = getStaticCatalogCtx();
  const collections = await loadCollections(ctx);
  const handle = toHandle(params.filter);
  const match = collections.find((c) => c.key === handle);

  // Unknown handle that Shopify doesn't know about → 404.
  if (!match) notFound();

  const products = await loadProductsByCollection(params.filter, ctx);
  const filters = [{ key: 'all', label: 'All' }, ...collections];
  const bannerKey = BANNER_KEYS.has(params.filter as CollectionKey)
    ? (params.filter as CollectionKey)
    : undefined;

  const breadcrumbLd = buildBreadcrumbLd(
    [
      { name: 'Home', url: '/' },
      { name: 'Shop', url: '/shop' },
      { name: match.label, url: `/shop/${params.filter}` },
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
        filter={handle}
        products={products}
        filters={filters}
        title={match.label}
      />
    </>
  );
}
