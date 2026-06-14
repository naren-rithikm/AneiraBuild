import 'server-only';
import { getRedis } from '@/lib/upstash';
import { logger } from '@/lib/logger';

/**
 * Distributed lock via Upstash `SET key value NX EX`. When Redis is not
 * configured, falls back to an in-memory map (single-instance only — NOT
 * safe for production multi-region; production MUST have Upstash).
 *
 * Lock key: `inventory:lock:<variantId>`. TTL: 10 seconds (long enough
 * to complete the Supabase reservation insert, short enough that a
 * crashed process doesn't deadlock the variant).
 */

const LOCK_TTL_SECONDS = 10;
const inMemoryLocks = new Map<string, number>();

export type Lock = { release: () => Promise<void> };

export async function acquireVariantLock(variantId: string): Promise<Lock | null> {
  const key = `inventory:lock:${variantId}`;
  const redis = getRedis();

  if (redis) {
    try {
      const token = `${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
      const ok = await redis.set(key, token, { nx: true, ex: LOCK_TTL_SECONDS });
      if (ok !== 'OK') return null;
      return {
        release: async () => {
          try {
            const current = await redis.get<string>(key);
            if (current === token) {
              await redis.del(key);
            }
          } catch (err) {
            logger.warn(
              { err: err instanceof Error ? err.message : String(err), variantId },
              'inventory: lock release failed',
            );
          }
        },
      };
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err), variantId },
        'inventory: redis lock failed, falling back to in-memory',
      );
    }
  }

  // In-memory fallback (single-process only).
  const now = Date.now();
  const expires = inMemoryLocks.get(key);
  if (expires && expires > now) return null;
  inMemoryLocks.set(key, now + LOCK_TTL_SECONDS * 1000);
  return {
    release: async () => {
      inMemoryLocks.delete(key);
    },
  };
}
