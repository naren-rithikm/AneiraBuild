import { revalidatePath, revalidateTag } from 'next/cache';
import { env } from '@/lib/env';
import { getRedis } from '@/lib/upstash';
import { logger } from '@/lib/logger';
import { processShopifyWebhook } from '@/lib/shopify/webhook-process';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// In-memory fallback dedupe set when Upstash isn't configured (dev only).
// Bounded so dev usage doesn't leak — older entries roll off when the
// limit is hit.
const inMemorySeen = new Set<string>();
const IN_MEMORY_CAP = 10_000;

async function markProcessed(webhookId: string): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    try {
      const key = `webhook:shopify:${webhookId}`;
      const ok = await redis.set(key, '1', { nx: true, ex: 86_400 });
      // Upstash returns 'OK' on first write, null when key already exists.
      return ok === 'OK';
    } catch (err) {
      logger.warn({ err, webhookId }, 'webhook: Redis dedupe failed, allowing dispatch');
      return true;
    }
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
    markProcessed,
    revalidatePath,
    revalidateTag,
  });
}
