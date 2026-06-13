// tests/unit/cms/public-readers.test.ts
import { describe, expect, test, vi, beforeEach } from 'vitest';

vi.mock('@/lib/cms/store', () => ({
  readCms: vi.fn()
}));

import {
  DEFAULT_ARTICLES,
  DEFAULT_ATELIER,
  DEFAULT_CARE,
  DEFAULT_EDITS,
  DEFAULT_MAISON,
  DEFAULT_PRESS,
  getAtelier,
  getCare,
  getCareTopic,
  getEdit,
  getEdits,
  getJournalArticle,
  getJournalArticles,
  getMaison,
  getPress
} from '@/lib/cms/public';
import { readCms } from '@/lib/cms/store';
import type {
  CmsEdit,
  CmsJournalArticle,
  CmsAtelier,
  CmsCareTopic
} from '@/lib/cms/types';

const emptyCms = {
  products: [],
  hero: null,
  journals: null,
  testimonials: null,
  collections: null,
  trust: null,
  metalPrices: null,
  banners: null,
  edits: null,
  policies: null,
  faq: null,
  atelier: null,
  maison: null,
  care: null,
  press: null,
  articles: null
};

describe('Stage D — editorial readers', () => {
  beforeEach(() => vi.clearAllMocks());

  // ── getEdits ─────────────────────────────────────────────────────

  test('getEdits returns DEFAULT_EDITS when CMS edits is null', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, edits: null } as never);
    const result = await getEdits();
    expect(result).toEqual(DEFAULT_EDITS);
    expect(result.length).toBeGreaterThan(0);
  });

  test('getEdits returns DEFAULT_EDITS when CMS edits is empty array', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, edits: [] } as never);
    const result = await getEdits();
    expect(result).toEqual(DEFAULT_EDITS);
  });

  test('getEdits returns CMS edits when populated', async () => {
    const customEdit: CmsEdit = {
      id: 'custom',
      slug: 'custom-edit',
      title: 'Custom Edit',
      eyebrow: 'EDIT NO. 99',
      heroImage: 'https://example.com/img.jpg',
      body: '<p>Custom body</p>',
      pieces: ['piece-a'],
      validFrom: null,
      validUntil: null,
      enabled: true
    };
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, edits: [customEdit] } as never);
    const result = await getEdits();
    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe('custom-edit');
  });

  // ── getEdit ──────────────────────────────────────────────────────

  test('getEdit returns matching edit by slug', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, edits: null } as never);
    const result = await getEdit('monsoon-2026');
    expect(result).not.toBeNull();
    expect(result?.slug).toBe('monsoon-2026');
  });

  test('getEdit returns null for unknown slug', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, edits: null } as never);
    const result = await getEdit('this-does-not-exist');
    expect(result).toBeNull();
  });

  test('getEdit excludes disabled edits', async () => {
    const disabledEdit: CmsEdit = {
      id: 'disabled',
      slug: 'disabled-slug',
      title: 'Disabled',
      eyebrow: '',
      heroImage: '',
      body: '<p>x</p>',
      pieces: [],
      validFrom: null,
      validUntil: null,
      enabled: false
    };
    vi.mocked(readCms).mockResolvedValue({
      ...emptyCms,
      edits: [disabledEdit]
    } as never);
    const result = await getEdit('disabled-slug');
    expect(result).toBeNull();
  });

  // ── getJournalArticles ───────────────────────────────────────────

  test('getJournalArticles falls back to DEFAULT_ARTICLES', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, articles: null } as never);
    const result = await getJournalArticles();
    expect(result).toEqual(DEFAULT_ARTICLES);
    expect(result.length).toBeGreaterThanOrEqual(2);
  });

  // ── getJournalArticle ────────────────────────────────────────────

  test('getJournalArticle returns article by slug', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, articles: null } as never);
    const result = await getJournalArticle('why-22kt-gold');
    expect(result).not.toBeNull();
    expect(result?.slug).toBe('why-22kt-gold');
    expect(result?.title).toContain('22kt');
  });

  test('getJournalArticle returns null for unknown slug', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, articles: null } as never);
    const result = await getJournalArticle('not-a-real-article');
    expect(result).toBeNull();
  });

  test('getJournalArticle excludes disabled articles', async () => {
    const disabled: CmsJournalArticle = {
      id: 'd',
      slug: 'disabled-article',
      tag: 'x',
      read: '1 min',
      image: '',
      title: 'Disabled',
      excerpt: '',
      bodyHtml: '<p>x</p>',
      author: 'x',
      publishedAt: '2026-01-01T00:00:00.000Z',
      enabled: false
    };
    vi.mocked(readCms).mockResolvedValue({
      ...emptyCms,
      articles: [disabled]
    } as never);
    expect(await getJournalArticle('disabled-article')).toBeNull();
  });

  // ── getAtelier ───────────────────────────────────────────────────

  test('getAtelier returns DEFAULT_ATELIER when CMS atelier is null', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, atelier: null } as never);
    const result = await getAtelier();
    expect(result).toEqual(DEFAULT_ATELIER);
    expect(result.flagshipAddress).toContain('Lalitha Thanga Maaligai');
  });

  test('getAtelier returns CMS atelier when present', async () => {
    const custom: CmsAtelier = {
      flagshipAddress: 'Custom address',
      flagshipMapEmbed: '',
      hours: [{ day: 'Daily', hours: '9–9' }],
      phone: '+91 11111 11111',
      whatsapp: '+91 11111 11111',
      email: 'custom@example.com',
      bookingNote: 'Custom note',
      travelOptions: {
        inStore: true,
        videoCall: false,
        homeVisit: false,
        homeVisitNote: ''
      }
    };
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, atelier: custom } as never);
    const result = await getAtelier();
    expect(result.flagshipAddress).toBe('Custom address');
  });

  // ── getMaison ────────────────────────────────────────────────────

  test('getMaison returns DEFAULT_MAISON when CMS maison is null', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, maison: null } as never);
    const result = await getMaison();
    expect(result).toEqual(DEFAULT_MAISON);
    expect(result.timeline.length).toBeGreaterThan(0);
  });

  // ── getCare / getCareTopic ───────────────────────────────────────

  test('getCare falls back to DEFAULT_CARE', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, care: null } as never);
    const result = await getCare();
    expect(result).toEqual(DEFAULT_CARE);
    expect(result.length).toBe(5);
  });

  test("getCareTopic('gold') returns the gold topic", async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, care: null } as never);
    const result = await getCareTopic('gold');
    expect(result).not.toBeNull();
    expect(result?.slug).toBe('gold');
    expect(result?.title).toContain('22kt');
  });

  test("getCareTopic('unknown') returns null", async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, care: null } as never);
    const result = await getCareTopic('unknown' as never);
    expect(result).toBeNull();
  });

  test('getCareTopic uses CMS care when present', async () => {
    const custom: CmsCareTopic = {
      id: 'c1',
      slug: 'gold',
      title: 'Custom gold care',
      excerpt: 'x',
      bodyHtml: '<p>x</p>',
      image: ''
    };
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, care: [custom] } as never);
    const result = await getCareTopic('gold');
    expect(result?.title).toBe('Custom gold care');
  });

  // ── getPress ─────────────────────────────────────────────────────

  test('getPress returns DEFAULT_PRESS when CMS press is null', async () => {
    vi.mocked(readCms).mockResolvedValue({ ...emptyCms, press: null } as never);
    const result = await getPress();
    expect(result).toEqual(DEFAULT_PRESS);
  });
});
