import { describe, test, expect, vi, beforeEach } from 'vitest';

// Mock next/headers so getClientIp() can return a controlled IP per test.
vi.mock('next/headers', () => ({
  headers: vi.fn()
}));
// Pin env to an empty object — disables the optional Supabase + Resend branches
// so the happy path doesn't depend on this machine's process.env.
vi.mock('@/lib/env', () => ({ env: {} }));
// Defensive — never call real Supabase even if branch is somehow entered.
vi.mock('@/lib/supabase', () => ({
  getSupabase: vi.fn()
}));

import { headers } from 'next/headers';
import { submitContactAction } from '@/actions/contact';

function mockIp(ip: string) {
  vi.mocked(headers).mockResolvedValue({
    get: (k: string) => (k === 'x-forwarded-for' ? ip : null)
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('submitContactAction', () => {
  test('honeypot triggered → returns ok silently', async () => {
    mockIp('1.1.1.1');
    const result = await submitContactAction({
      name: 'Spam Bot',
      email: 'bot@example.com',
      subject: 'buy now',
      message: 'click here cheap deals!!',
      website: 'http://spammer.example'
    });
    expect(result).toEqual({ ok: true });
  });

  test('invalid email → error', async () => {
    mockIp('2.2.2.2');
    const result = await submitContactAction({
      name: 'Real Person',
      email: 'not-an-email',
      subject: 'Question',
      message: 'I have a real question for the team.'
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/missing|invalid/i);
  });

  test('happy path → ok', async () => {
    mockIp('3.3.3.3');
    const result = await submitContactAction({
      name: 'Anika R.',
      email: 'anika@example.com',
      subject: 'Bridal choker question',
      message: 'Could I see the bridal layering edit in person next week?'
    });
    expect(result).toEqual({ ok: true });
  });

  test('rate limit hit → error', async () => {
    // Use a distinct IP so we don't interfere with other tests. Limit is 5/hr.
    const ip = '4.4.4.4';
    mockIp(ip);
    const body = {
      name: 'Repeat Customer',
      email: 'repeat@example.com',
      subject: 'Another question',
      message: 'Following up on my last note about the layering edit.'
    };
    const results = [];
    for (let i = 0; i < 6; i++) {
      results.push(await submitContactAction(body));
    }
    // First 5 succeed, the 6th must be blocked.
    expect(results.slice(0, 5).every((r) => r.ok)).toBe(true);
    expect(results[5]!.ok).toBe(false);
    if (!results[5]!.ok) {
      expect((results[5] as { ok: false; error: string }).error).toMatch(/too many/i);
    }
  });
});
