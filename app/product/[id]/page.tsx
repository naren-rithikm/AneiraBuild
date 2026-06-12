import { notFound } from 'next/navigation';
import PDPView from '@/components/PDPView';
import { loadProductByHandle, loadRelatedFor } from '@/lib/catalog-adapter';
import { getCatalogCtx } from '@/lib/request-context';
import { safeJsonLd } from '@/lib/cms/sanitize';
import BannerSlot from '@/components/banners/BannerSlot';

// Render product pages fully on-demand (dynamic), never prerendered.
//
// Why dynamic and not ISR/static:
//   1. The PDP reads request headers (buyer IP) via `getCatalogCtx()`. A page
//      that uses headers() cannot also be statically cached — mixing the two
//      triggers Next's "app-static-to-dynamic" error at runtime, which aborts
//      the in-flight Shopify fetch and 500s the page.
//   2. Prerendering at build is unsafe here: the build-time fetch layer can
//      serve this page's product-by-handle query a cached *list* response
//      (same GraphQL URL) with no `product` field, baking every PDP as
//      notFound() ("the piece has quietly moved").
// Dynamic rendering sidesteps both: each request fetches live from Shopify,
// exactly like local dev (which always worked). Fresh price/stock every view.
export const dynamic = 'force-dynamic';

type Params = { id: string };

export async function generateMetadata({ params }: { params: Params }) {
  const ctx = await getCatalogCtx();
  const p = await loadProductByHandle(params.id, ctx);
  if (!p) return { title: 'Aneira' };
  const description = (p.description || `${p.collection} — Aneira`).slice(0, 160);
  return {
    title: `${p.name} — Aneira`,
    description,
    openGraph: {
      title: `${p.name} — Aneira`,
      description,
      images: p.images[0] ? [{ url: p.images[0] }] : undefined,
      type: 'website',
    },
    alternates: {
      canonical: `/product/${p.id}`,
    },
  };
}

function productJsonLd(p: NonNullable<Awaited<ReturnType<typeof loadProductByHandle>>>) {
  return {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: p.name,
    description: p.description,
    image: p.images,
    sku: p.id,
    brand: { '@type': 'Brand', name: 'Aneira' },
    category: p.collection,
    offers: {
      '@type': 'Offer',
      url: `/product/${p.id}`,
      priceCurrency: 'INR',
      price: p.price.toFixed(2),
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  } as const;
}

function breadcrumbJsonLd(
  p: NonNullable<Awaited<ReturnType<typeof loadProductByHandle>>>
) {
  return {
    '@context': 'https://schema.org/',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Shop', item: '/shop' },
      {
        '@type': 'ListItem',
        position: 2,
        name: p.collection,
        item: `/shop/${p.collectionKey}`,
      },
      { '@type': 'ListItem', position: 3, name: p.name, item: `/product/${p.id}` },
    ],
  } as const;
}

export default async function ProductPage({ params }: { params: Params }) {
  const ctx = await getCatalogCtx();
  const product = await loadProductByHandle(params.id, ctx);
  if (!product) notFound();
  const related = await loadRelatedFor(params.id, ctx);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(productJsonLd(product)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd(product)) }}
      />
      <PDPView product={product} related={related} pdpMidBanner={<BannerSlot slot="pdp-mid" />} />
    </>
  );
}
