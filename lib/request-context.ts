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
  const h = await headers();
  const xff = h.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return h.get('x-real-ip') ?? undefined;
}

/**
 * One-shot helper: returns `{ buyerIp }` to pass to catalog-adapter calls.
 *
 *   const product = await loadProductByHandle(handle, await getCatalogCtx());
 */
export async function getCatalogCtx(): Promise<{ buyerIp?: string }> {
  return { buyerIp: await getBuyerIp() };
}
