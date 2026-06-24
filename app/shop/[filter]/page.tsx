import { notFound } from 'next/navigation';
import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import LabGrownFeature from '@/components/LabGrownFeature';
import {
  loadAllProducts,
  loadProductsByCollection,
  loadCollections,
  deriveTypeFilters,
  deriveTagFilters,
  dedupeFilters,
  mainCollectionChips,
  jewelleryTypeSlug,
  tagSlug,
} from '@/lib/catalog-adapter';
import { KEY_TO_SHOPIFY_HANDLE } from '@/lib/shopify/adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import type { CollectionKey } from '@/lib/cms/types';
import { buildBreadcrumbLd } from '@/lib/seo/jsonld';
import { safeJsonLd } from '@/lib/cms/sanitize';
import { env } from '@/lib/env';

const SITE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira.co').replace(
  /\/$/,
  ''
);

export const revalidate = 10;

type Params = { filter: string };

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
  const chip =
    deriveTypeFilters(products).find((t) => t.key === params.filter) ??
    deriveTagFilters(products).find((t) => t.key === params.filter) ??
    (await loadCollections()).find((c) => c.key === toHandle(params.filter));
  return {
    title: chip ? `${chip.label} — Aneira` : 'Collection — Aneira',
    alternates: { canonical: `/shop/${params.filter}` },
  };
}

export default async function ShopFilterPage({ params }: { params: Params }) {
  const ctx = getStaticCatalogCtx();
  const [products, collections] = await Promise.all([
    loadAllProducts(ctx),
    loadCollections(ctx),
  ]);
  // Collections stay as top-level tabs; jewellery-type chips live inside the
  // Filter panel. Tag chips are dropped from the UI, but the route handler
  // below still resolves `tag-*` paths so existing links keep working.
  const typeFilters = deriveTypeFilters(products);
  const tagFilters = deriveTagFilters(products);
  const filters = dedupeFilters([
    { key: 'all', label: 'All' },
    ...mainCollectionChips(collections),
    ...typeFilters,
    ...tagFilters,
  ]);

  let viewProducts;
  let title: string;
  let bannerKey: CollectionKey | undefined;

  if (params.filter.startsWith('type-')) {
    // Jewellery-type collection (ring, chain, necklace…).
    const match = typeFilters.find((t) => t.key === params.filter);
    if (!match) notFound();
    const slug = params.filter.slice('type-'.length);
    viewProducts = products.filter(
      (p) => p.jewelleryType && jewelleryTypeSlug(p.jewelleryType) === slug
    );
    title = match.label;
  } else if (params.filter.startsWith('tag-')) {
    // Tag collection (signature, bestseller, trending…).
    const match = tagFilters.find((t) => t.key === params.filter);
    if (!match) notFound();
    const slug = params.filter.slice('tag-'.length);
    // Compare via slug — raw tags can carry spaces / punctuation Next's
    // route segment can't represent; matching on slug fixes audit S2.
    viewProducts = products.filter((p) =>
      (p.tags ?? []).some((t) => tagSlug(t) === slug)
    );
    title = match.label;
  } else {
    // Real Shopify collection (e.g. the nav "Lab-Grown" → lab-diamond).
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

  // The Lab-Grown collection leads with the "Same fire. Same forever."
  // editorial; the products (with tabs + filter) follow below.
  const isLabGrown = toHandle(params.filter) === KEY_TO_SHOPIFY_HANDLE['lab-diamond'];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <BannerSlot slot="plp-top" collectionKey={bannerKey} />
      <ShopView
        filter={toHandle(params.filter)}
        products={viewProducts}
        filters={filters}
        title={title}
        intro={isLabGrown ? <LabGrownFeature hideCta /> : null}
      />
    </>
  );
}
