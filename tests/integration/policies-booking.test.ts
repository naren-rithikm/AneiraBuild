import { describe, test, expect, vi } from 'vitest';

vi.mock('@/lib/cms/store', () => ({
  readCms: vi.fn().mockResolvedValue({})
}));

describe('Stage E — public.ts readers', () => {
  test('getPolicies returns DEFAULT_POLICIES when CMS empty', async () => {
    const { getPolicies, DEFAULT_POLICIES } = await import('@/lib/cms/public');
    const policies = await getPolicies();
    expect(policies.length).toBe(6);
    expect(policies).toEqual(DEFAULT_POLICIES);
    expect(policies.map((p) => p.slug)).toEqual([
      'privacy',
      'terms',
      'returns',
      'shipping',
      'refund',
      'cookies'
    ]);
  });

  test('getPolicy("privacy") returns the matching policy', async () => {
    const { getPolicy } = await import('@/lib/cms/public');
    const policy = await getPolicy('privacy');
    expect(policy).not.toBeNull();
    expect(policy!.slug).toBe('privacy');
    expect(policy!.title).toMatch(/privacy/i);
  });

  test('getFaq filters disabled and sorts by order', async () => {
    const { readCms } = await import('@/lib/cms/store');
    vi.mocked(readCms).mockResolvedValueOnce({
      faq: [
        {
          id: 'a',
          category: 'bridal',
          question: 'Q1',
          answerHtml: '<p>A1</p>',
          order: 2,
          enabled: true
        },
        {
          id: 'b',
          category: 'bridal',
          question: 'Disabled',
          answerHtml: '<p>X</p>',
          order: 1,
          enabled: false
        },
        {
          id: 'c',
          category: 'bridal',
          question: 'Q0',
          answerHtml: '<p>A0</p>',
          order: 0,
          enabled: true
        }
      ]
    } as never);
    const { getFaq } = await import('@/lib/cms/public');
    const faq = await getFaq();
    expect(faq.map((f) => f.id)).toEqual(['c', 'a']);
  });
});

describe('Stage E — page route imports + default exports', () => {
  test('privacy page is a function', async () => {
    const m = await import('@/app/(legal)/privacy/page');
    expect(typeof m.default).toBe('function');
  });
  test('terms page is a function', async () => {
    const m = await import('@/app/(legal)/terms/page');
    expect(typeof m.default).toBe('function');
  });
  test('returns page is a function', async () => {
    const m = await import('@/app/(legal)/returns/page');
    expect(typeof m.default).toBe('function');
  });
  test('shipping page is a function', async () => {
    const m = await import('@/app/(legal)/shipping/page');
    expect(typeof m.default).toBe('function');
  });
  test('refund page is a function', async () => {
    const m = await import('@/app/(legal)/refund/page');
    expect(typeof m.default).toBe('function');
  });
  test('cookies page is a function', async () => {
    const m = await import('@/app/(legal)/cookies/page');
    expect(typeof m.default).toBe('function');
  });
  test('faq page is a function', async () => {
    const m = await import('@/app/faq/page');
    expect(typeof m.default).toBe('function');
  });
  test('contact page is a function', async () => {
    const m = await import('@/app/contact/page');
    expect(typeof m.default).toBe('function');
  });
  test('atelier book page is a function', async () => {
    const m = await import('@/app/atelier/book/page');
    expect(typeof m.default).toBe('function');
  });
});
