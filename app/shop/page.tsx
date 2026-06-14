import { Suspense } from 'react';
import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import { loadAllProducts } from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';

export const metadata = {
  title: 'Collections — Aneira',
  description: 'Browse the full Aneira collection.'
};

// Re-render at most once a minute so new/edited Shopify products appear
// automatically. Pairs with `getStaticCatalogCtx()` to keep this page
// statically rendered + edge-cached (no `headers()` access).
export const revalidate = 60;

export default async function ShopPage() {
  const products = await loadAllProducts(getStaticCatalogCtx());
  return (
    <>
      <BannerSlot slot="plp-top" />
      <Suspense fallback={null}>
        <ShopView filter="all" products={products} />
      </Suspense>
    </>
  );
}
