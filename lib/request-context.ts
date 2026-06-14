import 'server-only';
import { headers } from 'next/headers';

/**
 * Reads the buyer's IP from request headers for forwarding to the
 * Storefront API via the `Shopify-Storefront-Buyer-IP` header. Required
 * to make Shopify rate-limit cost land on the buyer instead of Vercel's
 * egress IP (shared budget burns out fast under load).
 *
 * Vercel sets `x-forwarded-for` with the chain `<client>, <proxy>, …`;
 * the first entry is the original buyer.
 */
export async function getBuyerIp(): Promise<string | undefined> {
  // `headers()` throws when invoked outside a request scope (e.g. during static
  // prerendering). Buyer IP is a best-effort optimisation, so swallow that and
  // return undefined rather than letting it break catalog rendering.
  try {
    const h = await headers();
    const xff = h.get('x-forwarded-for');
    if (xff) {
      const first = xff.split(',')[0]?.trim();
      if (first) return first;
    }
    return h.get('x-real-ip') ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * One-shot helper: returns `{ buyerIp }` to pass to catalog-adapter calls.
 *
 *   const product = await loadProductByHandle(handle, await getCatalogCtx());
 *
 * Use ONLY where buyer IP forwarding matters (cart mutations — fraud signal
 * for Shopify). Calling `headers()` here opts the entire page out of static
 * caching at the edge.
 */
export async function getCatalogCtx(): Promise<{ buyerIp?: string }> {
  return { buyerIp: await getBuyerIp() };
}

/**
 * Static-friendly variant of {@link getCatalogCtx} for catalog READS (product
 * list, product by handle, signature picks). Returns the same shape but does
 * NOT touch `headers()`, so pages calling this can be statically rendered /
 * edge-cached via `revalidate`.
 *
 * Use on `/`, `/shop`, `/shop/[filter]`, `/product/[id]` — anywhere we only
 * read catalog data. Keep {@link getCatalogCtx} for cart actions, where we
 * want buyer IP attached to fraud-sensitive Storefront API mutations.
 */
export function getStaticCatalogCtx(): { buyerIp?: string } {
  return { buyerIp: undefined };
}
