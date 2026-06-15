import { afterEach, describe, expect, test, vi } from 'vitest';

/**
 * `getClientIp` is the security boundary for every per-IP rate limit
 * and audit log entry. If the priority order is wrong (or a header is
 * trusted that the platform doesn't sanitize), an attacker can rotate
 * the value to bypass throttles. These tests pin the contract.
 */

const headerStore = new Map<string, string>();

vi.mock('next/headers', () => ({
  headers: async () => ({
    get: (name: string) => headerStore.get(name.toLowerCase()) ?? null,
  }),
}));

afterEach(() => {
  headerStore.clear();
});

function setHeaders(map: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(map)) {
    if (v !== undefined) headerStore.set(k.toLowerCase(), v);
  }
}

describe('getClientIp — header priority', () => {
  test('prefers x-vercel-forwarded-for over everything else', async () => {
    const { getClientIp } = await import('@/lib/client-ip');
    setHeaders({
      'x-vercel-forwarded-for': '203.0.113.7',
      'x-real-ip': '198.51.100.99',
      'x-forwarded-for': '192.0.2.1, 10.0.0.1',
    });
    expect(await getClientIp()).toBe('203.0.113.7');
  });

  test('returns leftmost of x-vercel-forwarded-for when proxy-chained', async () => {
    const { getClientIp } = await import('@/lib/client-ip');
    setHeaders({ 'x-vercel-forwarded-for': '203.0.113.7, 76.76.21.21' });
    expect(await getClientIp()).toBe('203.0.113.7');
  });

  test('falls back to x-real-ip when x-vercel-forwarded-for is missing', async () => {
    const { getClientIp } = await import('@/lib/client-ip');
    setHeaders({
      'x-real-ip': '198.51.100.99',
      'x-forwarded-for': '192.0.2.1',
    });
    expect(await getClientIp()).toBe('198.51.100.99');
  });

  test('falls back to leftmost x-forwarded-for when neither Vercel header is present', async () => {
    const { getClientIp } = await import('@/lib/client-ip');
    setHeaders({ 'x-forwarded-for': '192.0.2.1, 10.0.0.1' });
    expect(await getClientIp()).toBe('192.0.2.1');
  });

  test('returns "anonymous" when no IP header is set', async () => {
    const { getClientIp } = await import('@/lib/client-ip');
    expect(await getClientIp()).toBe('anonymous');
  });

  test('ignores whitespace-only headers', async () => {
    const { getClientIp } = await import('@/lib/client-ip');
    setHeaders({
      'x-vercel-forwarded-for': '   ',
      'x-real-ip': '198.51.100.99',
    });
    expect(await getClientIp()).toBe('198.51.100.99');
  });
});
