import { revalidatePath, revalidateTag } from 'next/cache';
import { env } from '@/lib/env';
import { getRedis } from '@/lib/upstash';
import { processShopifyWebhook } from '@/lib/shopify/webhook-process';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// In-memory fallback dedupe set when Upstash isn't configured (dev only).
// Bounded so dev usage doesn't leak — older entries roll off when the
// limit is hit.
const inMemorySeen = new Set<string>();
const IN_MEMORY_CAP = 10_000;

// Shopify retries delivery for up to 48h. The dedupe entry must outlive
// the retry window or a replay attempt after expiry would succeed. 7d gives
// generous headroom and is still bounded so Upstash never fills up.
const DEDUPE_TTL_SECONDS = 7 * 24 * 60 * 60;

async function markProcessed(webhookId: string): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    const key = `webhook:shopify:${webhookId}`;
    // Let the error propagate. The process layer maps it to 503 so
    // Shopify retries, instead of fail-open dispatch that would let a
    // replay through during a transient Upstash outage.
    const ok = await redis.set(key, '1', { nx: true, ex: DEDUPE_TTL_SECONDS });
    // Upstash returns 'OK' on first write, null when key already exists.
    return ok === 'OK';
  }

  if (inMemorySeen.has(webhookId)) return false;
  if (inMemorySeen.size >= IN_MEMORY_CAP) {
    // Drop the first entry inserted (Set iteration order is insertion order).
    const first = inMemorySeen.values().next().value;
    if (first) inMemorySeen.delete(first);
  }
  inMemorySeen.add(webhookId);
  return true;
}

export async function POST(req: Request): Promise<Response> {
  return processShopifyWebhook(req, {
    secret: env.SHOPIFY_WEBHOOK_SECRET,
    expectedShopDomain: env.SHOPIFY_STORE_DOMAIN,
    markProcessed,
    revalidatePath,
    revalidateTag,
  });
}
