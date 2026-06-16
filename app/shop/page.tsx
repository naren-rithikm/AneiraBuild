import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import { loadAllProducts, loadCollections } from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';

export const metadata = {
  title: 'Collections — Aneira',
  description: 'Browse the full Aneira collection.'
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
  return (
    <>
      <BannerSlot slot="plp-top" />
      <ShopView filter="all" products={products} filters={filters} title="All Pieces" />
    </>
  );
}
