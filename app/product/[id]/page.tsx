import { notFound } from 'next/navigation';
import PDPView from '@/components/PDPView';
import {
  loadAllProducts,
  loadProductByHandle,
  loadRelatedFor,
} from '@/lib/catalog-adapter';
import { getCatalogCtx } from '@/lib/request-context';
import { safeJsonLd } from '@/lib/cms/sanitize';
import BannerSlot from '@/components/banners/BannerSlot';

// Re-render at most once a minute so Shopify edits (price, images, copy,
// availability) surface automatically, without a redeploy.
export const revalidate = 60;

export async function generateStaticParams() {
  // Prerender the real Shopify (+ admin) products at build time. If Shopify is
  // unreachable or no keys are set, return nothing — pages render on-demand and
  // unknown handles 404. No mock handles are ever emitted.
  try {
    const products = await loadAllProducts();
    return products.map((p) => ({ id: p.id }));
  } catch {
    return [];
  }
}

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
