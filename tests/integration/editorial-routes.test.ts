import { describe, test, expect, vi } from 'vitest';

vi.mock('@/lib/cms/store', () => ({
  readCms: vi.fn().mockResolvedValue({})
}));

describe('Stage D editorial pages — imports + default exports', () => {
  test('journal index page is a function', async () => {
    const m = await import('@/app/journal/page');
    expect(typeof m.default).toBe('function');
  });
  test('journal slug page is a function', async () => {
    const m = await import('@/app/journal/[slug]/page');
    expect(typeof m.default).toBe('function');
  });
  test('edits slug page is a function', async () => {
    const m = await import('@/app/edits/[slug]/page');
    expect(typeof m.default).toBe('function');
  });
  test('maison page is a function', async () => {
    const m = await import('@/app/maison/page');
    expect(typeof m.default).toBe('function');
  });
  test('atelier page is a function', async () => {
    const m = await import('@/app/atelier/page');
    expect(typeof m.default).toBe('function');
  });
  test('care index page is a function', async () => {
    const m = await import('@/app/care/page');
    expect(typeof m.default).toBe('function');
  });
  test('care topic page is a function', async () => {
    const m = await import('@/app/care/[topic]/page');
    expect(typeof m.default).toBe('function');
  });
  test('press page is a function', async () => {
    const m = await import('@/app/press/page');
    expect(typeof m.default).toBe('function');
  });
});
