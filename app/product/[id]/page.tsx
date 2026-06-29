import { notFound } from 'next/navigation';
import PDPView from '@/components/PDPView';
import {
  loadProductByHandle,
  loadRelatedFor,
  loadMetalRates,
} from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import { safeJsonLd, cleanProductHtml } from '@/lib/cms/sanitize';
import BannerSlot from '@/components/banners/BannerSlot';
import { buildBreadcrumbLd, buildProductLd } from '@/lib/seo/jsonld';
import { env } from '@/lib/env';
import { computeJewelleryPrice } from '@/lib/jewellery-price';

const SITE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira.co').replace(
  /\/$/,
  ''
);

// ISR: serve a cached PDP at the edge, regenerate at most once every 10s so a
// metal-rate change in the Shopify `metal_rates` metaobject reaches customers
// within ~10 seconds on a normal refresh (no hard-refresh needed). The price is
// computed live from that rate, so the window is deliberately short. On-demand
// revalidation (metaobject webhook + the admin "Refresh prices" button) makes a
// rate change effectively instant; this 10s window is the automatic backstop.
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
//     not at build, then are cached at the edge with a 10s revalidate.
export const revalidate = 10;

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

export default async function ProductPage({ params }: { params: Params }) {
  const ctx = getStaticCatalogCtx();
  // Fetch product + related + today's metal rates in parallel. The metal-rates
  // read is one Storefront query against the `metal_rates` metaobject; it
  // returns null when the entry doesn't exist or isn't Storefront-accessible,
  // in which case the breakup is skipped and the PDP shows the Shopify price.
  const [product, related, rates] = await Promise.all([
    loadProductByHandle(params.id, ctx),
    loadRelatedFor(params.id, ctx),
    loadMetalRates(ctx),
  ]);
  if (!product) notFound();
  // Sold out (tracked inventory hit 0 with "stop selling") → hide the page too.
  if (product.availableForSale === false) notFound();

  // Live jewellery price breakup from the product's pricing metafields +
  // today's metaobject rates: total = (weight×rate + making + stone) + 3% GST.
  // Null when the product has no pricing metafields → PDP shows Shopify price.
  const priceBreakup = computeJewelleryPrice(product.pricing, rates);

  // Apply live jewellery pricing to the "goes well with" mini cards so they
  // show the same computed total (and any discount) as their own PDP, rather
  // than a raw ₹0 Shopify price for metafield-priced pieces.
  const goesWellWith = (product.goesWellWith ?? []).map((g) => {
    const b = computeJewelleryPrice(g.pricing, rates);
    if (!b) return g;
    return {
      ...g,
      price: b.total,
      compareAtPrice: b.mrpTotal > b.total ? b.mrpTotal : g.compareAtPrice,
    };
  });

  // Build JSON-LD via the shared SEO module — absolute URLs, multi-variant
  // AggregateOffer, price>0 guard, real availability. Returns null when
  // unsafe to emit (price=0 / no images); we just skip the script tag in
  // that case rather than emit invalid Search Console schema.
  const productLd = buildProductLd({ product, siteUrl: SITE_URL });
  const breadcrumbLd = buildBreadcrumbLd(
    [
      { name: 'Shop', url: '/shop' },
      { name: product.collection, url: `/shop/${product.collectionKey}` },
      { name: product.name, url: `/product/${product.id}` },
    ],
    SITE_URL
  );

  return (
    <>
      {productLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(productLd) }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <PDPView
        product={product}
        related={related}
        goesWellWith={goesWellWith}
        descriptionHtml={cleanProductHtml(product.descriptionHtml)}
        pdpMidBanner={<BannerSlot slot="pdp-mid" />}
        priceBreakup={priceBreakup}
      />
    </>
  );
}
