import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import { loadAllProducts } from '@/lib/catalog-adapter';
import { getCatalogCtx } from '@/lib/request-context';

export const metadata = {
  title: 'Collections — Aneira',
  description: 'Browse the full Aneira collection.'
};

export default async function ShopPage() {
  const products = await loadAllProducts(await getCatalogCtx());
  return (
    <>
      <BannerSlot slot="plp-top" />
      <ShopView filter="all" products={products} />
    </>
  );
}
