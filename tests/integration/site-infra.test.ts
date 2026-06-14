import { describe, test, expect, vi } from 'vitest';

vi.mock('@/lib/cms/store', () => ({ readCms: vi.fn().mockResolvedValue({}) }));

describe('Stage I site infra — module exports', () => {
  test('sitemap is a function', async () => {
    const m = await import('@/app/sitemap');
    expect(typeof m.default).toBe('function');
  });

  test('robots is a function', async () => {
    const m = await import('@/app/robots');
    expect(typeof m.default).toBe('function');
  });

  test('manifest is a function', async () => {
    const m = await import('@/app/manifest');
    expect(typeof m.default).toBe('function');
  });
});
