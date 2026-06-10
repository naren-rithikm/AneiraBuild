import { z } from 'zod';
import type {
  CmsEdit,
  CmsPolicy,
  CmsFaqEntry,
  CmsAtelier,
  CmsMaison,
  CmsCareTopic,
  CmsPress,
  CmsJournalArticle,
  CmsTestimonial,
} from './types';

// Reusable scalar bits
const isoDateOrNull = z
  .string()
  .datetime({ offset: true })
  .nullable()
  .or(z.literal('').transform(() => null));
const trimmed = (max: number) =>
  z.string().trim().max(max);

/**
 * Safe URL allowlist for CMS-supplied URLs that flow into `<img src>`,
 * `<a href>`, or `<iframe src>`. Allows:
 *   - http: / https: absolute URLs
 *   - mailto: / tel: contact URLs (a/href only — never src)
 *   - leading-slash relative paths
 *   - empty string (means "unset")
 *
 * Rejects: javascript:, data:, vbscript:, file:, blob:, about:, etc.
 */
const SAFE_URL_RE = /^(?:https?:\/\/|mailto:|tel:|\/[^/])/;
const url = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (s) => s === '' || SAFE_URL_RE.test(s),
    'must be http/https, mailto:, tel:, or a relative path starting with /',
  );

/**
 * Map-embed URLs are dropped straight into `<iframe src>`. Restrict to
 * known map providers' embed endpoints. Empty string = no map.
 */
const MAP_EMBED_HOST_RE =
  /^https:\/\/(?:www\.)?(?:google\.com\/maps\/embed|openstreetmap\.org\/export\/embed)/i;
const mapEmbedUrl = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (s) => s === '' || MAP_EMBED_HOST_RE.test(s),
    'must be a Google Maps or OpenStreetMap embed URL',
  );

const handle = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]*$/, 'lowercase, digits, hyphen only')
  .max(80);

const email = z.string().trim().email().max(160).or(z.literal(''));

export const editSchema = z.object({
  id: trimmed(64).min(1),
  slug: handle,
  title: trimmed(160),
  eyebrow: trimmed(80),
  heroImage: url,
  body: trimmed(20_000),
  pieces: z.array(handle).max(50),
  validFrom: isoDateOrNull,
  validUntil: isoDateOrNull,
  enabled: z.boolean(),
}) satisfies z.ZodType<CmsEdit>;

export const editsSchema = z.array(editSchema).max(200);

export const policySlugSchema = z.enum([
  'privacy', 'terms', 'returns', 'shipping', 'refund', 'cookies',
]);

export const policySchema = z.object({
  slug: policySlugSchema,
  title: trimmed(120),
  lastUpdated: trimmed(40),
  bodyHtml: trimmed(50_000),
}) satisfies z.ZodType<CmsPolicy>;

export const policiesSchema = z.array(policySchema).max(20);

export const faqCategorySchema = z.enum([
  'bridal', 'lab-grown', 'sizing', 'care', 'shipping', 'returns', 'custom',
]);

export const faqEntrySchema = z.object({
  id: trimmed(64).min(1),
  category: faqCategorySchema,
  question: trimmed(280),
  answerHtml: trimmed(10_000),
  order: z.number().int().min(0).max(10_000),
  enabled: z.boolean(),
}) satisfies z.ZodType<CmsFaqEntry>;

export const faqSchema = z.array(faqEntrySchema).max(500);

export const atelierSchema = z.object({
  flagshipAddress: trimmed(400),
  flagshipMapEmbed: mapEmbedUrl,
  hours: z.array(z.object({
    day: trimmed(40),
    hours: trimmed(60),
  })).max(14),
  phone: trimmed(40),
  whatsapp: trimmed(40),
  email,
  bookingNote: trimmed(400),
  travelOptions: z.object({
    inStore: z.boolean(),
    videoCall: z.boolean(),
    homeVisit: z.boolean(),
    homeVisitNote: trimmed(400),
  }),
}) satisfies z.ZodType<CmsAtelier>;

export const maisonSchema = z.object({
  intro: trimmed(4_000),
  founderName: trimmed(120),
  founderQuote: trimmed(1_000),
  founderImage: url,
  timeline: z.array(z.object({
    year: trimmed(20),
    title: trimmed(120),
    body: trimmed(1_000),
  })).max(40),
  craftsmen: z.array(z.object({
    name: trimmed(120),
    role: trimmed(120),
    image: url,
    tenure: trimmed(80),
  })).max(40),
}) satisfies z.ZodType<CmsMaison>;

export const careSlugSchema = z.enum(['gold', 'silver', 'lab-grown', 'pearls', 'hallmark']);

export const careTopicSchema = z.object({
  id: trimmed(64).min(1),
  slug: careSlugSchema,
  title: trimmed(120),
  excerpt: trimmed(400),
  bodyHtml: trimmed(20_000),
  image: url,
}) satisfies z.ZodType<CmsCareTopic>;

export const careSchema = z.array(careTopicSchema).max(40);

export const pressSchema = z.object({
  outlets: z.array(z.object({
    name: trimmed(120),
    logo: url,
    href: url,
  })).max(80),
  features: z.array(z.object({
    id: trimmed(64).min(1),
    outlet: trimmed(120),
    date: trimmed(40),
    title: trimmed(240),
    href: url,
    quote: trimmed(800),
  })).max(200),
}) satisfies z.ZodType<CmsPress>;

export const journalArticleSchema = z.object({
  id: trimmed(64).min(1),
  slug: handle.min(1),
  tag: trimmed(80),
  read: trimmed(40),
  image: url,
  title: trimmed(200),
  excerpt: trimmed(400),
  bodyHtml: trimmed(40_000),
  author: trimmed(120),
  publishedAt: z.string().datetime({ offset: true }).or(z.literal('')),
  pullquote: trimmed(800).optional(),
  relatedSlugs: z.array(handle).max(20).optional(),
  enabled: z.boolean(),
}) satisfies z.ZodType<CmsJournalArticle>;

export const journalArticlesSchema = z.array(journalArticleSchema).max(200);

// Extend the existing testimonial schema (optional rating now)
export const testimonialSchema = z.object({
  id: trimmed(64).min(1),
  quote: trimmed(800),
  name: trimmed(120),
  context: trimmed(120),
  avatar: url,
  rating: z.number().int().min(1).max(5).optional(),
}) satisfies z.ZodType<CmsTestimonial>;

export const testimonialsSchema = z.array(testimonialSchema).max(200);
