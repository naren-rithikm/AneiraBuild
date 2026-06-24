import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import {
  loadAllProducts,
  loadCollections,
  deriveTypeFilters,
  deriveTagFilters,
  dedupeFilters,
  mainCollectionChips,
} from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import { buildBreadcrumbLd } from '@/lib/seo/jsonld';
import { safeJsonLd } from '@/lib/cms/sanitize';
import { env } from '@/lib/env';

const SITE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira.co').replace(
  /\/$/,
  ''
);

export const metadata = {
  title: 'Collections — Aneira',
  description: 'Browse the full Aneira collection.',
  alternates: { canonical: '/shop' },
};

// 10s ISR so live metal-rate changes reach card prices within ~10s (matches the
// PDP), while new/edited Shopify products + collections still appear
// automatically. Pairs with `getStaticCatalogCtx()` to keep this page
// statically rendered + edge-cached (no `headers()` access).
export const revalidate = 10;

export default async function ShopPage() {
  const ctx = getStaticCatalogCtx();
  const [products, collections] = await Promise.all([
    loadAllProducts(ctx),
    loadCollections(ctx),
  ]);
  // Top tabs = "All" + the four primary collections only. Jewellery-type
  // chips (ring, chain…) and Shopify tag chips (signature, custom tags…) are
  // passed through to live inside the Filter panel.
  const filters = dedupeFilters([
    { key: 'all', label: 'All' },
    ...mainCollectionChips(collections),
    ...deriveTypeFilters(products),
    ...deriveTagFilters(products),
  ]);
  const breadcrumbLd = buildBreadcrumbLd(
    [
      { name: 'Home', url: '/' },
      { name: 'Shop', url: '/shop' },
    ],
    SITE_URL
  );
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <BannerSlot slot="plp-top" />
      <ShopView filter="all" products={products} filters={filters} title="All Pieces" />
    </>
  );
}
