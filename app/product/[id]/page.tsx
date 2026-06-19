import { notFound } from 'next/navigation';
import PDPView from '@/components/PDPView';
import PriceBreakup from '@/components/PriceBreakup';
import { loadProductByHandle, loadRelatedFor } from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import { safeJsonLd, cleanProductHtml } from '@/lib/cms/sanitize';
import BannerSlot from '@/components/banners/BannerSlot';
import { buildBreadcrumbLd, buildProductLd } from '@/lib/seo/jsonld';
import { env } from '@/lib/env';
import { computeBreakup, type BreakupResult } from '@/lib/pricing/breakup';
import { extractPricingInputs } from '@/lib/pricing/metafields';
import { fetchMetalRates } from '@/lib/shopify/metal-rates';
import { logger } from '@/lib/logger';

const SITE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira-build.vercel.app').replace(
  /\/$/,
  ''
);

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

export default async function ProductPage({ params }: { params: Params }) {
  const ctx = getStaticCatalogCtx();
  // Fetch product + related + current metal rates in parallel. The
  // metal-rates read is one Storefront query against the `current-rates`
  // metaobject; it returns null if the operator hasn't created the entry,
  // in which case `breakup` skips and the PDP renders just the price.
  const [product, related, rates] = await Promise.all([
    loadProductByHandle(params.id, ctx),
    loadRelatedFor(params.id, ctx),
    fetchMetalRates(),
  ]);
  if (!product) notFound();

  // Compute the breakup server-side. Single function = both the
  // displayed table and (in a follow-up PR) the variant.price recompute
  // use the same numbers — by construction, the breakup grand total =
  // what Shopify charges.
  const pricingInputs = extractPricingInputs(product.rawMetafields ?? []);
  const breakup: BreakupResult = rates
    ? computeBreakup(pricingInputs, rates)
    : { ok: false, skipReason: 'rate_not_set' };

  // Visibility log. When the breakup component doesn't render the
  // operator has no way to know WHY from the rendered HTML alone (the
  // section just disappears). This single log line surfaces in Vercel
  // function logs the moment the page is requested, so the operator
  // can search "pdp: breakup" and see: rate metaobject missing? specific
  // metafield missing? typo in metal_type? Logged once per render —
  // ISR de-duplicates beyond that.
  logger.info(
    {
      handle: product.id,
      ratesReceived: rates !== null,
      metafieldCount: (product.rawMetafields ?? []).filter(Boolean).length,
      inputs: pricingInputs,
      breakup: breakup.ok
        ? { ok: true, grandTotal: breakup.totals.grandTotalFinalValue }
        : { ok: false, skipReason: breakup.skipReason },
    },
    'pdp: breakup state'
  );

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
        descriptionHtml={cleanProductHtml(product.descriptionHtml)}
        pdpMidBanner={<BannerSlot slot="pdp-mid" />}
        priceBreakup={
          <PriceBreakup
            result={breakup}
            // Show the diagnostic placeholder on Vercel previews +
            // local dev so the operator can see exactly which
            // metafield / metaobject field is missing. Stays silent
            // in production (real customer never sees the placeholder).
            showDiagnostic={process.env.VERCEL_ENV !== 'production'}
          />
        }
      />
    </>
  );
}
