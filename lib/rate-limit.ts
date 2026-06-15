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
        // Fail-CLOSED. A fail-open during Upstash outage would let an
        // attacker brute-force admin login / OTP / contact / cart actions
        // with no throttle. Refuse instead and let Upstash recover.
        logger.error(
          { err: err instanceof Error ? err.message : String(err), prefix: cfg.prefix },
          'rate-limit: Upstash unreachable, failing closed'
        );
        return { allowed: false, remaining: 0, retryAfterMs: 30_000 };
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

// Common limiters (lazy — built on first import call site)
export const otpRequestLimiter = rateLimiter({
  windowMs: 15 * 60_000,
  max: 3,
  prefix: 'otp:req',
});
export const otpRequestByIpLimiter = rateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  prefix: 'otp:req:ip',
});
export const otpVerifyLimiter = rateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  prefix: 'otp:vfy',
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
