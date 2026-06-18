import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import { loadAllProducts, loadCollections } from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import { buildBreadcrumbLd } from '@/lib/seo/jsonld';
import { safeJsonLd } from '@/lib/cms/sanitize';
import { env } from '@/lib/env';

const SITE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira-build.vercel.app').replace(
  /\/$/,
  ''
);

export const metadata = {
  title: 'Collections — Aneira',
  description: 'Browse the full Aneira collection.',
  alternates: { canonical: '/shop' },
};

// Re-render at most once a minute so new/edited Shopify products + collections
// appear automatically. Pairs with `getStaticCatalogCtx()` to keep this page
// statically rendered + edge-cached (no `headers()` access).
export const revalidate = 60;

export default async function ShopPage() {
  const ctx = getStaticCatalogCtx();
  const [products, collections] = await Promise.all([
    loadAllProducts(ctx),
    loadCollections(ctx)
  ]);
  const filters = [{ key: 'all', label: 'All' }, ...collections];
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
