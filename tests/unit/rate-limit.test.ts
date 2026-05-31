import { beforeEach, describe, expect, test, vi } from 'vitest';

// Force the in-memory backend by ensuring Upstash env vars are absent.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

describe('rateLimiter — config validation', () => {
  test('rejects non-integer / sub-1 max', async () => {
    const { rateLimiter } = await import('@/lib/rate-limit');
    expect(() => rateLimiter({ windowMs: 60_000, max: 0 })).toThrow(/max/);
    expect(() => rateLimiter({ windowMs: 60_000, max: 1.5 })).toThrow(/max/);
  });

  test('rejects windowMs < 1000', async () => {
    const { rateLimiter } = await import('@/lib/rate-limit');
    expect(() => rateLimiter({ windowMs: 500, max: 5 })).toThrow(/windowMs/);
  });
});

describe('rateLimiter — memory backend sliding window', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  test('allows requests up to max within window', async () => {
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 3,
      prefix: `t-allow-${Math.random()}`,
    });
    expect((await rl.check('k')).allowed).toBe(true);
    expect((await rl.check('k')).allowed).toBe(true);
    expect((await rl.check('k')).allowed).toBe(true);
  });

  test('rejects the (max+1)th request inside window with retryAfterMs > 0', async () => {
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 3,
      prefix: `t-reject-${Math.random()}`,
    });
    await rl.check('k');
    vi.advanceTimersByTime(10_000);
    await rl.check('k');
    vi.advanceTimersByTime(10_000);
    await rl.check('k');
    const fourth = await rl.check('k');
    expect(fourth.allowed).toBe(false);
    expect(fourth.remaining).toBe(0);
    expect(fourth.retryAfterMs).toBeGreaterThan(0);
    expect(fourth.retryAfterMs).toBeLessThanOrEqual(60_000);
  });

  test('reopens window after the oldest hit ages out', async () => {
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 2,
      prefix: `t-reopen-${Math.random()}`,
    });
    await rl.check('k'); // t=0
    vi.advanceTimersByTime(30_000);
    await rl.check('k'); // t=30s
    expect((await rl.check('k')).allowed).toBe(false); // t=30s, would be 3rd

    vi.advanceTimersByTime(40_000); // t=70s — first hit aged out
    expect((await rl.check('k')).allowed).toBe(true);
  });

  test('reset() clears the bucket', async () => {
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 1,
      prefix: `t-reset-${Math.random()}`,
    });
    expect((await rl.check('k')).allowed).toBe(true);
    expect((await rl.check('k')).allowed).toBe(false);
    await rl.reset('k');
    expect((await rl.check('k')).allowed).toBe(true);
  });

  test('different keys are independent', async () => {
    const { rateLimiter } = await import('@/lib/rate-limit');
    const rl = rateLimiter({
      windowMs: 60_000,
      max: 1,
      prefix: `t-keys-${Math.random()}`,
    });
    expect((await rl.check('a')).allowed).toBe(true);
    expect((await rl.check('b')).allowed).toBe(true);
    expect((await rl.check('a')).allowed).toBe(false);
  });
});
