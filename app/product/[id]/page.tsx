import { notFound } from 'next/navigation';
import PDPView from '@/components/PDPView';
import { loadProductByHandle, loadRelatedFor } from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import { safeJsonLd, cleanProductHtml } from '@/lib/cms/sanitize';
import BannerSlot from '@/components/banners/BannerSlot';

// ISR: serve a cached PDP at the edge, regenerate at most once a minute so
// price / stock / copy edits made in Shopify surface automatically.
//
// History — why this used to be `force-dynamic`:
//   1. PDP previously read buyer IP via `getCatalogCtx()` (headers()), which
//      is incompatible with static caching and triggered Next's
//      "app-static-to-dynamic" error at runtime.
//   2. Prerendering at build was unsafe because the build-time fetch layer
//      could serve this page's product-by-handle query a cached *list*
//      response (same GraphQL URL) with no `product` field, baking every
//      PDP as notFound() ("the piece has quietly moved").
// Both are now mitigated:
//   - We use `getStaticCatalogCtx()` (no headers() — buyer IP is only useful
//     on cart mutations, not on catalog reads).
//   - We do NOT `generateStaticParams`, so PDPs render on first request,
//     not at build, then are cached at the edge with a 60s revalidate.
export const revalidate = 60;

type Params = { id: string };

export async function generateMetadata({ params }: { params: Params }) {
  const ctx = getStaticCatalogCtx();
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
  const ctx = getStaticCatalogCtx();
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
      <PDPView
        product={product}
        related={related}
        descriptionHtml={cleanProductHtml(product.descriptionHtml)}
        pdpMidBanner={<BannerSlot slot="pdp-mid" />}
      />
    </>
  );
}
