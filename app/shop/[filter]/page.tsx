import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import ShopView from '@/components/ShopView';
import BannerSlot from '@/components/banners/BannerSlot';
import { COLLECTION_LABELS, loadProductsByCollection } from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import type { CollectionKey } from '@/lib/cms/types';

// Re-render at most once a minute so new/edited Shopify products in this
// collection appear automatically, without a redeploy or webhooks.
export const revalidate = 60;

const VALID = new Set<CollectionKey>([
  'everyday-gold',
  'bridal-gold',
  'lab-diamond',
  'silver'
]);

export function generateStaticParams() {
  return [...VALID].map((filter) => ({ filter }));
}

type Params = { filter: string };

export function generateMetadata({ params }: { params: Params }) {
  const label = COLLECTION_LABELS[params.filter];
  return label ? { title: `${label} — Aneira` } : { title: 'Collection — Aneira' };
}

export default async function ShopFilterPage({ params }: { params: Params }) {
  if (!VALID.has(params.filter as CollectionKey)) notFound();
  const filter = params.filter as CollectionKey;
  const products = await loadProductsByCollection(filter, getStaticCatalogCtx());
  return (
    <>
      <BannerSlot slot="plp-top" collectionKey={filter} />
      <Suspense fallback={null}>
        <ShopView filter={filter} products={products} />
      </Suspense>
    </>
  );
}
