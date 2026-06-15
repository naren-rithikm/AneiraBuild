/**
 * Sliding-window rate limit.
 *
 * Backed by @upstash/ratelimit when UPSTASH_REDIS_REST_URL is configured.
 * Falls back to an in-memory store for local development and tests so the
 * module remains usable without Redis.
 *
 * Usage:
 *   const rl = rateLimiter({ windowMs: 15 * 60_000, max: 3 });
 *   const { allowed, retryAfterMs } = await rl.check(`otp:${email}`);
 */

import { Ratelimit } from '@upstash/ratelimit';
import { getRedis } from '@/lib/upstash';
import { logger } from '@/lib/logger';

export interface RateLimitConfig {
  windowMs: number;
  max: number;
  prefix?: string;
  /**
   * Behaviour when the Upstash REST call fails (network blip, 5xx).
   *
   *   `'memory'` (default) — fall back to the in-memory store. Throttle
   *     becomes per-instance (state lost on cold-start) but stays alive
   *     during a brief outage. Right for commerce paths (cart, checkout,
   *     enquiry, contact) where a dead form during a 30-second Upstash
   *     hiccup is pure revenue loss.
   *
   *   `'closed'` — return `allowed:false`. Right for auth/admin paths
   *     where the abuse case (brute-forcing during an outage) outweighs
   *     a few minutes of unavailability.
   */
  failMode?: 'memory' | 'closed';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface RateLimiter {
  check(key: string): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}

interface MemoryEntry {
  hits: number[];
}

class MemoryStore {
  private map = new Map<string, MemoryEntry>();
  private readonly maxSize = 50_000;

  get(key: string): MemoryEntry | undefined {
    return this.map.get(key);
  }

  set(key: string, entry: MemoryEntry): void {
    if (this.map.size >= this.maxSize) {
      const dropCount = Math.ceil(this.maxSize * 0.1);
      const keys = this.map.keys();
      for (let i = 0; i < dropCount; i++) {
        const k = keys.next().value;
        if (k === undefined) break;
        this.map.delete(k);
      }
    }
    this.map.set(key, entry);
  }

  delete(key: string): void {
    this.map.delete(key);
  }
}

const globalMemoryStore = new MemoryStore();

function memoryLimiter(cfg: RateLimitConfig): RateLimiter {
  const prefix = cfg.prefix ?? 'rl';
  return {
    async check(key: string): Promise<RateLimitResult> {
      const k = `${prefix}:${key}`;
      const now = Date.now();
      const cutoff = now - cfg.windowMs;
      const entry = globalMemoryStore.get(k) ?? { hits: [] };
      const recent = entry.hits.filter((t) => t > cutoff);
      if (recent.length >= cfg.max) {
        const oldest = recent[0]!;
        const retryAfterMs = Math.max(cfg.windowMs - (now - oldest), 0);
        globalMemoryStore.set(k, { hits: recent });
        return { allowed: false, remaining: 0, retryAfterMs };
      }
      recent.push(now);
      globalMemoryStore.set(k, { hits: recent });
      return {
        allowed: true,
        remaining: cfg.max - recent.length,
        retryAfterMs: 0,
      };
    },
    async reset(key: string): Promise<void> {
      globalMemoryStore.delete(`${prefix}:${key}`);
    },
  };
}

function upstashLimiter(cfg: RateLimitConfig): RateLimiter {
  const redis = getRedis();
  if (!redis) throw new Error('upstashLimiter called without Redis');
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(cfg.max, `${Math.ceil(cfg.windowMs / 1000)} s`),
    prefix: cfg.prefix ?? 'rl',
    analytics: false,
  });
  // Per-limiter memory fallback so failover is degraded-but-present,
  // not a hard block on commerce paths during a transient outage.
  const memoryFallback = memoryLimiter(cfg);
  const failMode = cfg.failMode ?? 'memory';
  return {
    async check(key: string): Promise<RateLimitResult> {
      try {
        const r = await limiter.limit(key);
        return {
          allowed: r.success,
          remaining: r.remaining,
          retryAfterMs: r.success ? 0 : Math.max(r.reset - Date.now(), 0),
        };
      } catch (err) {
        if (failMode === 'closed') {
          logger.error(
            { err: err instanceof Error ? err.message : String(err), prefix: cfg.prefix },
            'rate-limit: Upstash unreachable, failing closed'
          );
          return { allowed: false, remaining: 0, retryAfterMs: 30_000 };
        }
        logger.warn(
          { err: err instanceof Error ? err.message : String(err), prefix: cfg.prefix },
          'rate-limit: Upstash unreachable, falling back to in-memory'
        );
        return memoryFallback.check(key);
      }
    },
    async reset(key: string): Promise<void> {
      try {
        const k = `${cfg.prefix ?? 'rl'}:${key}`;
        await redis.del(k);
      } catch {
        // ignore
      }
    },
  };
}

export function rateLimiter(cfg: RateLimitConfig): RateLimiter {
  if (!Number.isInteger(cfg.max) || cfg.max < 1) {
    throw new Error('rateLimiter: max must be ≥1');
  }
  if (!Number.isInteger(cfg.windowMs) || cfg.windowMs < 1000) {
    throw new Error('rateLimiter: windowMs must be ≥1000');
  }
  return getRedis() ? upstashLimiter(cfg) : memoryLimiter(cfg);
}

// Common limiters (lazy — built on first import call site).
// OTP limiters are auth-class — fail-CLOSED to prevent brute-forcing
// during an Upstash outage. Commerce limiters below default to the
// memory fallback so transient REST blips don't kill checkout.
export const otpRequestLimiter = rateLimiter({
  windowMs: 15 * 60_000,
  max: 3,
  prefix: 'otp:req',
  failMode: 'closed',
});
export const otpRequestByIpLimiter = rateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  prefix: 'otp:req:ip',
  failMode: 'closed',
});
export const otpVerifyLimiter = rateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  prefix: 'otp:vfy',
  failMode: 'closed',
});
export const enquiryLimiter = rateLimiter({
  windowMs: 60 * 60_000,
  max: 10,
  prefix: 'enq',
});
export const checkoutLimiter = rateLimiter({
  windowMs: 5 * 60_000,
  max: 20,
  prefix: 'checkout',
});
export const cloudinarySignLimiter = rateLimiter({
  windowMs: 60_000,
  max: 30,
  prefix: 'cld',
});
export const cartLimiter = rateLimiter({
  windowMs: 60_000,
  max: 30,
  prefix: 'cart',
});
// Wishlist actions are auth-gated, so we key per-customer instead of
// per-IP. 60/min covers normal browsing (toggle on every product card)
// with margin; sustained abuse from a single account would burn through
// it. Higher than `cart` because /shop pages can render many toggles.
export const wishlistLimiter = rateLimiter({
  windowMs: 60_000,
  max: 60,
  prefix: 'wishlist',
});
