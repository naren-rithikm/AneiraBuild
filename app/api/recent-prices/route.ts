import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  loadProductByHandle,
  loadMetalRates,
} from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import { computeJewelleryPrice } from '@/lib/jewellery-price';
import { logger } from '@/lib/logger';

// Node runtime (catalog + logger aren't Edge-safe). Pinned to Mumbai.
export const runtime = 'nodejs';
export const preferredRegion = 'bom1';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  handles: z.array(z.string().min(1).max(120)).max(12),
});

/**
 * Current display prices for the homepage "Recently Viewed" grid. The grid
 * reads stored items from localStorage (which may carry a stale price from an
 * earlier visit) and calls this to refresh each price to the live computed
 * total — same maths as the PDP/cards.
 */
export async function POST(req: Request): Promise<Response> {
  let handles: string[];
  try {
    handles = bodySchema.parse(await req.json()).handles;
  } catch {
    return NextResponse.json({ prices: {} }, { status: 400 });
  }
  if (handles.length === 0) return NextResponse.json({ prices: {} });

  const ctx = getStaticCatalogCtx();
  try {
    const rates = await loadMetalRates(ctx);
    const entries = await Promise.all(
      handles.map(async (handle) => {
        const p = await loadProductByHandle(handle, ctx);
        if (!p) return null;
        const breakup = computeJewelleryPrice(p.pricing, rates);
        const price = breakup ? breakup.total : p.price;
        const compareAtPrice = breakup
          ? breakup.mrpTotal > breakup.total
            ? breakup.mrpTotal
            : p.compareAtPrice
          : p.compareAtPrice;
        return [handle, { price, compareAtPrice }] as const;
      })
    );
    const prices = Object.fromEntries(entries.filter(Boolean) as [string, unknown][]);
    return NextResponse.json({ prices });
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'recent-prices: lookup failed'
    );
    return NextResponse.json({ prices: {} });
  }
}
