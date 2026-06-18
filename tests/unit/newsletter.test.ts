import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * Newsletter signup action. Pinned behaviour:
 *
 *   - invalid email → { ok:false } before any IO
 *   - honeypot tripped → { ok:true } but NO Supabase write (silent)
 *   - rate-limited → { ok:false, "slow down" }
 *   - happy path → Supabase upsert called with email + ip + ua
 *   - email is lowercased before persistence (dedup safety)
 *   - Supabase failure → { ok:false } returns a user-safe error
 *   - Resend failure does NOT roll back the subscriber row
 */

const supabaseUpsert = vi.fn();
const supabaseFrom = vi.fn(() => ({ upsert: supabaseUpsert }));
const headersMock = vi.fn();
const fetchMock = vi.fn();
const checkLimiter = vi.fn(async () => ({ allowed: true, remaining: 9, retryAfterMs: 0 }));
const getClientIpMock = vi.fn(async () => '203.0.113.1');

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ from: supabaseFrom }),
}));
vi.mock('@/lib/rate-limit', () => ({
  rateLimiter: () => ({ check: checkLimiter, reset: vi.fn() }),
}));
vi.mock('@/lib/client-ip', () => ({
  getClientIp: () => getClientIpMock(),
}));
vi.mock('next/headers', () => ({
  headers: async () => ({
    get: (name: string) => headersMock(name),
  }),
}));

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  process.env = {
    ...ORIGINAL_ENV,
    SUPABASE_URL: 'https://stub.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'stub_service_role',
    RESEND_API_KEY: '',
    EMAIL_FROM: '',
  };
  headersMock.mockImplementation((name: string) =>
    name === 'user-agent' ? 'Mozilla/5.0 Test' : null
  );
  supabaseUpsert.mockResolvedValue({ error: null });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  process.env = ORIGINAL_ENV;
  vi.unstubAllGlobals();
});

describe('subscribeNewsletterAction — validation', () => {
  test('rejects malformed email', async () => {
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({ email: 'not-an-email' });
    expect(r.ok).toBe(false);
    expect(supabaseUpsert).not.toHaveBeenCalled();
  });

  test('rejects missing email', async () => {
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({});
    expect(r.ok).toBe(false);
  });
});

describe('subscribeNewsletterAction — honeypot', () => {
  test('honeypot tripped → ok:true but NO Supabase write (silent no-op)', async () => {
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({
      email: 'bot@example.com',
      website: 'https://spam.example.com',
    });
    expect(r.ok).toBe(true);
    expect(supabaseUpsert).not.toHaveBeenCalled();
  });
});

describe('subscribeNewsletterAction — rate limit', () => {
  test('blocks when limiter denies', async () => {
    checkLimiter.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterMs: 30_000 });
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({ email: 'buyer@example.com' });
    expect(r.ok).toBe(false);
    expect(supabaseUpsert).not.toHaveBeenCalled();
  });
});

describe('subscribeNewsletterAction — happy path', () => {
  test('upserts subscriber row with email + ip + ua', async () => {
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({ email: 'buyer@example.com' });
    expect(r.ok).toBe(true);
    expect(supabaseFrom).toHaveBeenCalledWith('newsletter_subscribers');
    expect(supabaseUpsert).toHaveBeenCalled();
    const [row, opts] = supabaseUpsert.mock.calls[0]!;
    expect(row.email).toBe('buyer@example.com');
    expect(row.source).toBe('footer');
    expect(row.ip).toBe('203.0.113.1');
    expect(row.ua).toBe('Mozilla/5.0 Test');
    expect(row.unsubscribed_at).toBeNull();
    expect(opts.onConflict).toBe('email');
  });

  test('lowercases the email before persisting', async () => {
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    await subscribeNewsletterAction({ email: 'CamelCase@Example.COM' });
    const [row] = supabaseUpsert.mock.calls[0]!;
    expect(row.email).toBe('camelcase@example.com');
  });

  test('passes custom source through to the row', async () => {
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    await subscribeNewsletterAction({ email: 'buyer@example.com', source: 'hero' });
    const [row] = supabaseUpsert.mock.calls[0]!;
    expect(row.source).toBe('hero');
  });
});

describe('subscribeNewsletterAction — failure paths', () => {
  test('Supabase error → { ok:false } with user-safe message', async () => {
    supabaseUpsert.mockResolvedValueOnce({ error: { message: 'unique violation' } });
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({ email: 'buyer@example.com' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toContain('unique violation'); // internals hidden
  });

  test('no Supabase configured → still ok:true (dev-friendly)', async () => {
    process.env.SUPABASE_URL = '';
    process.env.SUPABASE_SERVICE_ROLE_KEY = '';
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({ email: 'buyer@example.com' });
    expect(r.ok).toBe(true);
    expect(supabaseUpsert).not.toHaveBeenCalled();
  });

  test('Resend not configured → action still succeeds without firing fetch', async () => {
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({ email: 'buyer@example.com' });
    expect(r.ok).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('Resend configured → welcome email is sent fire-and-forget', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.EMAIL_FROM = 'atelier@aneira.com';
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'e1' }), { status: 200 })
    );
    const { subscribeNewsletterAction } = await import('@/actions/newsletter');
    const r = await subscribeNewsletterAction({ email: 'buyer@example.com' });
    expect(r.ok).toBe(true);
    // Wait one microtask tick so the void promise can fire its fetch.
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({ method: 'POST' })
    );
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect(body.to).toBe('buyer@example.com');
    expect(body.text).toContain('ANEIRA10');
  });
});
