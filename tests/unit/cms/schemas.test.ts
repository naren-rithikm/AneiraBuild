import { describe, expect, test } from 'vitest';
import {
  editSchema, faqEntrySchema, policySchema, atelierSchema,
  maisonSchema, careTopicSchema, pressSchema, journalArticleSchema,
} from '@/lib/cms/schemas';

describe('Stage B Zod schemas — happy path', () => {
  test('editSchema accepts a valid edit', () => {
    expect(() => editSchema.parse({
      id: 'e1', slug: 'monsoon', title: 'Monsoon Edit', eyebrow: 'New',
      heroImage: 'https://example.com/h.jpg', body: '<p>...</p>',
      pieces: ['ring-001'], validFrom: null, validUntil: null, enabled: true,
    })).not.toThrow();
  });

  test('faqEntrySchema accepts a valid entry', () => {
    expect(() => faqEntrySchema.parse({
      id: 'f1', category: 'sizing', question: 'How to size?',
      answerHtml: '<p>...</p>', order: 1, enabled: true,
    })).not.toThrow();
  });

  test('policySchema accepts a valid policy', () => {
    expect(() => policySchema.parse({
      slug: 'shipping', title: 'Shipping', lastUpdated: '2026-06-10',
      bodyHtml: '<p>...</p>',
    })).not.toThrow();
  });

  test('atelierSchema accepts minimal atelier', () => {
    expect(() => atelierSchema.parse({
      flagshipAddress: 'Chennai', flagshipMapEmbed: '',
      hours: [{ day: 'Mon-Sat', hours: '10-7' }],
      phone: '+91…', whatsapp: '+91…', email: 'h@a.co',
      bookingNote: '', travelOptions: { inStore: true, videoCall: false, homeVisit: false, homeVisitNote: '' },
    })).not.toThrow();
  });

  test('maisonSchema accepts minimal maison', () => {
    expect(() => maisonSchema.parse({
      intro: '...', founderName: 'L', founderQuote: '...',
      founderImage: '', timeline: [], craftsmen: [],
    })).not.toThrow();
  });

  test('careTopicSchema accepts a valid topic', () => {
    expect(() => careTopicSchema.parse({
      id: 'c1', slug: 'gold', title: 'Gold care',
      excerpt: 'How to', bodyHtml: '<p>...</p>', image: '',
    })).not.toThrow();
  });

  test('pressSchema accepts minimal press', () => {
    expect(() => pressSchema.parse({ outlets: [], features: [] })).not.toThrow();
  });

  test('journalArticleSchema accepts a valid article', () => {
    expect(() => journalArticleSchema.parse({
      id: 'a1', slug: 'bridal', tag: 'Edit', read: '8 min',
      image: '', title: 'Bridal', excerpt: '...', bodyHtml: '<p>...</p>',
      author: 'Aneira', publishedAt: '', enabled: true,
    })).not.toThrow();
  });
});

describe('Stage B Zod schemas — rejection', () => {
  test('editSchema rejects invalid slug (uppercase)', () => {
    expect(() => editSchema.parse({
      id: 'e1', slug: 'Monsoon', title: 'x', eyebrow: '', heroImage: '',
      body: '', pieces: [], validFrom: null, validUntil: null, enabled: true,
    })).toThrow();
  });

  test('faqEntrySchema rejects bad category', () => {
    expect(() => faqEntrySchema.parse({
      id: 'f1', category: 'random', question: 'x',
      answerHtml: '', order: 0, enabled: true,
    } as never)).toThrow();
  });

  test('policySchema rejects unknown slug', () => {
    expect(() => policySchema.parse({
      slug: 'fake', title: 'x', lastUpdated: '', bodyHtml: '',
    } as never)).toThrow();
  });

  test('careTopicSchema rejects unknown slug', () => {
    expect(() => careTopicSchema.parse({
      id: 'c1', slug: 'platinum', title: 'x', excerpt: '', bodyHtml: '', image: '',
    } as never)).toThrow();
  });
});

describe('Stage B Zod schemas — XSS / URL safety', () => {
  test('editSchema rejects javascript: scheme in heroImage', () => {
    expect(() => editSchema.parse({
      id: 'e1', slug: 'x', title: 'x', eyebrow: '',
      heroImage: 'javascript:alert(1)',
      body: '', pieces: [], validFrom: null, validUntil: null, enabled: true,
    })).toThrow();
  });

  test('editSchema rejects data: scheme in heroImage', () => {
    expect(() => editSchema.parse({
      id: 'e1', slug: 'x', title: 'x', eyebrow: '',
      heroImage: 'data:text/html,<script>',
      body: '', pieces: [], validFrom: null, validUntil: null, enabled: true,
    })).toThrow();
  });

  test('editSchema accepts https URL in heroImage', () => {
    expect(() => editSchema.parse({
      id: 'e1', slug: 'x', title: 'x', eyebrow: '',
      heroImage: 'https://cdn.example/h.jpg',
      body: '', pieces: [], validFrom: null, validUntil: null, enabled: true,
    })).not.toThrow();
  });

  test('editSchema accepts relative path /uploads/x.jpg in heroImage', () => {
    expect(() => editSchema.parse({
      id: 'e1', slug: 'x', title: 'x', eyebrow: '',
      heroImage: '/uploads/x.jpg',
      body: '', pieces: [], validFrom: null, validUntil: null, enabled: true,
    })).not.toThrow();
  });

  test('atelierSchema rejects non-map URL in flagshipMapEmbed', () => {
    expect(() => atelierSchema.parse({
      flagshipAddress: '', flagshipMapEmbed: 'https://evil.example/iframe',
      hours: [], phone: '', whatsapp: '', email: '',
      bookingNote: '',
      travelOptions: { inStore: false, videoCall: false, homeVisit: false, homeVisitNote: '' },
    })).toThrow();
  });

  test('atelierSchema rejects javascript: in flagshipMapEmbed', () => {
    expect(() => atelierSchema.parse({
      flagshipAddress: '', flagshipMapEmbed: 'javascript:alert(1)',
      hours: [], phone: '', whatsapp: '', email: '',
      bookingNote: '',
      travelOptions: { inStore: false, videoCall: false, homeVisit: false, homeVisitNote: '' },
    })).toThrow();
  });

  test('atelierSchema accepts Google Maps embed URL', () => {
    expect(() => atelierSchema.parse({
      flagshipAddress: 'Chennai', flagshipMapEmbed: 'https://www.google.com/maps/embed?pb=foo',
      hours: [], phone: '', whatsapp: '', email: 'h@a.co',
      bookingNote: '',
      travelOptions: { inStore: true, videoCall: false, homeVisit: false, homeVisitNote: '' },
    })).not.toThrow();
  });

  test('atelierSchema rejects malformed email', () => {
    expect(() => atelierSchema.parse({
      flagshipAddress: 'x', flagshipMapEmbed: '',
      hours: [], phone: '', whatsapp: '', email: 'not-an-email',
      bookingNote: '',
      travelOptions: { inStore: true, videoCall: false, homeVisit: false, homeVisitNote: '' },
    })).toThrow();
  });

  test('atelierSchema accepts empty email (unset)', () => {
    expect(() => atelierSchema.parse({
      flagshipAddress: 'x', flagshipMapEmbed: '',
      hours: [], phone: '', whatsapp: '', email: '',
      bookingNote: '',
      travelOptions: { inStore: true, videoCall: false, homeVisit: false, homeVisitNote: '' },
    })).not.toThrow();
  });

  test('careTopicSchema rejects vbscript: in image', () => {
    expect(() => careTopicSchema.parse({
      id: 'c1', slug: 'gold', title: 'x', excerpt: '',
      bodyHtml: '', image: 'vbscript:msgbox',
    })).toThrow();
  });
});
