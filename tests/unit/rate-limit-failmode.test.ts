import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * Failure-mode contract test. The two failure paths are the ones the
 * 307-test suite did not cover — the regression they protect against
 * (uniform fail-closed killing the checkout path during an Upstash
 * blip) was a real one caught in code review, not by tests. Pin the
 * behavior so a future "clean up the limiter" change can't reintroduce
 * the bug.
 */

const mockLimit = vi.fn();

vi.mock('@/lib/upstash', () => ({
  getRedis: () => ({ del: vi.fn() }),
}));

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = (_max: number, _window: string) => ({});
    constructor(_cfg: unknown) {}
    async limit(key: string) {
      return mockLimit(key);
    }
  },
}));

beforeEach(() => {
  mockLimit.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('rateLimiter — failMode contract', () => {
  test('default (memory) falls back to in-memory throttle on Upstash error — checkout stays alive', async () => {
    mockLimit.mockRejectedValue(new Error('upstash down'));
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 3,
      prefix: `failmode-mem-${Math.random()}`,
    });

    // First three calls allowed by in-memory fallback…
    expect((await rl.check('shopper-A')).allowed).toBe(true);
    expect((await rl.check('shopper-A')).allowed).toBe(true);
    expect((await rl.check('shopper-A')).allowed).toBe(true);
    // …fourth blocked by the SAME in-memory limit. We don't fail
    // open — degraded-but-present throttle, not no-throttle.
    const fourth = await rl.check('shopper-A');
    expect(fourth.allowed).toBe(false);
    expect(fourth.retryAfterMs).toBeGreaterThan(0);
  });

  test('failMode:"closed" blocks immediately on Upstash error — admin login refuses brute-force', async () => {
    mockLimit.mockRejectedValue(new Error('upstash down'));
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 5,
      prefix: `failmode-closed-${Math.random()}`,
      failMode: 'closed',
    });

    const r = await rl.check('attacker-ip');
    expect(r.allowed).toBe(false);
    expect(r.remaining).toBe(0);
    expect(r.retryAfterMs).toBeGreaterThan(0);
  });

  test('happy path: Upstash success returns its verdict directly', async () => {
    mockLimit.mockResolvedValue({
      success: true,
      remaining: 4,
      reset: Date.now() + 30_000,
    });
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 5,
      prefix: `failmode-ok-${Math.random()}`,
    });
    const r = await rl.check('shopper-B');
    expect(r.allowed).toBe(true);
    expect(r.remaining).toBe(4);
  });
});
