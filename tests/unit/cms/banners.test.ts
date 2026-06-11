// tests/unit/cms/banners.test.ts
import { describe, expect, test, vi, beforeEach } from 'vitest';

vi.mock('@/lib/cms/store', () => ({
  readCms: vi.fn(),
}));

import { getBannerForSlot } from '@/lib/cms/banners';
import { readCms } from '@/lib/cms/store';

describe('getBannerForSlot — date window', () => {
  beforeEach(() => vi.clearAllMocks());

  test('returns banner inside its validity window', async () => {
    const now = Date.now();
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'announce', enabled: true,
        validFrom: new Date(now - 1000).toISOString(),
        validUntil: new Date(now + 60000).toISOString(),
        variant: 'minimal', eyebrow: '', titleHtml: '',
        body: 'Free shipping', ctaText: '', ctaHref: '/',
        textColor: 'cream', surface: 'navy'
      }]
    } as never);
    const b = await getBannerForSlot('announce');
    expect(b).not.toBeNull();
    expect(b?.id).toBe('b1');
  });

  test('skips banner whose validUntil is in the past', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'announce', enabled: true,
        validFrom: null,
        validUntil: new Date(Date.now() - 1000).toISOString(),
        variant: 'minimal', eyebrow: '', titleHtml: '',
        body: 'Past', ctaText: '', ctaHref: '/',
        textColor: 'cream', surface: 'navy'
      }]
    } as never);
    expect(await getBannerForSlot('announce')).toBeNull();
  });

  test('skips banner whose validFrom is in the future', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'announce', enabled: true,
        validFrom: new Date(Date.now() + 60000).toISOString(),
        validUntil: null,
        variant: 'minimal', eyebrow: '', titleHtml: '',
        body: 'Future', ctaText: '', ctaHref: '/',
        textColor: 'cream', surface: 'navy'
      }]
    } as never);
    expect(await getBannerForSlot('announce')).toBeNull();
  });

  test('skips disabled banner even when window is active', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'announce', enabled: false,
        validFrom: null, validUntil: null,
        variant: 'minimal', eyebrow: '', titleHtml: '',
        body: 'Disabled', ctaText: '', ctaHref: '/',
        textColor: 'cream', surface: 'navy'
      }]
    } as never);
    expect(await getBannerForSlot('announce')).toBeNull();
  });

  test('plp-top with collectionKey returns only matching banner', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [
        { id: 'a', slot: 'plp-top', enabled: true, validFrom: null, validUntil: null,
          variant: 'rich', eyebrow: '', titleHtml: '', body: 'A',
          ctaText: '', ctaHref: '/', textColor: 'cream', surface: 'navy',
          collectionKey: 'bridal-gold' },
        { id: 'b', slot: 'plp-top', enabled: true, validFrom: null, validUntil: null,
          variant: 'rich', eyebrow: '', titleHtml: '', body: 'B',
          ctaText: '', ctaHref: '/', textColor: 'cream', surface: 'navy',
          collectionKey: 'silver' }
      ]
    } as never);
    const r = await getBannerForSlot('plp-top', { collectionKey: 'silver' });
    expect(r?.id).toBe('b');
  });

  test('plp-top with no collectionKey on banner matches any collection request', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'plp-top', enabled: true,
        validFrom: null, validUntil: null,
        variant: 'rich', eyebrow: '', titleHtml: '', body: 'Anywhere',
        ctaText: '', ctaHref: '/', textColor: 'cream', surface: 'navy',
        collectionKey: null
      }]
    } as never);
    const r = await getBannerForSlot('plp-top', { collectionKey: 'silver' });
    expect(r?.id).toBe('b1');
  });

  test('plp-top with mismatched collectionKey returns null', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'plp-top', enabled: true,
        validFrom: null, validUntil: null,
        variant: 'rich', eyebrow: '', titleHtml: '', body: 'Bridal',
        ctaText: '', ctaHref: '/', textColor: 'cream', surface: 'navy',
        collectionKey: 'bridal-gold'
      }]
    } as never);
    expect(await getBannerForSlot('plp-top', { collectionKey: 'silver' })).toBeNull();
  });

  test('returns null when no banners present', async () => {
    vi.mocked(readCms).mockResolvedValue({ banners: null } as never);
    expect(await getBannerForSlot('announce')).toBeNull();
  });

  test('returns null when banners array empty', async () => {
    vi.mocked(readCms).mockResolvedValue({ banners: [] } as never);
    expect(await getBannerForSlot('announce')).toBeNull();
  });
});
