'use server';

import { cookies } from 'next/headers';
import { getClientIp } from '@/lib/client-ip';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  ADMIN_COOKIE,
  createAdminToken,
  isAdminConfigured,
  isDevAdminBypass,
  verifyAdminPassword,
  verifyAdminToken
} from '@/lib/cms/auth';
import { readCms, saveUploadBytes, updateCms } from '@/lib/cms/store';
import {
  ALLOWED_EXTENSIONS,
  UploadValidationError,
  validateImageUpload
} from '@/lib/cms/upload-validate';
import { rateLimiter } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import type {
  CmsAtelier,
  CmsBanner,
  CmsCareTopic,
  CmsCollectionCard,
  CmsEdit,
  CmsFaqEntry,
  CmsHero,
  CmsJournal,
  CmsJournalArticle,
  CmsMaison,
  CmsMetalPrices,
  CmsPolicy,
  CmsPress,
  CmsProduct,
  CmsTestimonial,
  CmsTrustItem
} from '@/lib/cms/types';
import {
  atelierSchema,
  careSchema,
  editsSchema,
  faqSchema,
  journalArticlesSchema,
  maisonSchema,
  policiesSchema,
  pressSchema
} from '@/lib/cms/schemas';
import { requireAdmin } from '@/lib/cms/rbac';
import { logAdminAction } from '@/lib/cms/audit';

// ── rate limiters ───────────────────────────────────────────────────────

// Admin limiters fail-CLOSED. The threat (brute-force during an Upstash
// outage) outweighs the cost of a temporarily unreachable admin panel.
// Commerce limiters (cart, contact, etc) fail to in-memory so checkout
// stays alive — see lib/rate-limit.ts for the failMode contract.
const adminLoginLimiter = rateLimiter({
  windowMs: 15 * 60_000,
  max: 5,
  prefix: 'admin:login',
  failMode: 'closed',
});

const adminUploadLimiter = rateLimiter({
  windowMs: 60 * 60_000,
  max: 30,
  prefix: 'admin:upload',
  failMode: 'closed',
});

const adminDeleteLimiter = rateLimiter({
  windowMs: 60 * 60_000,
  max: 60,
  prefix: 'admin:delete',
  failMode: 'closed',
});

// ── auth ────────────────────────────────────────────────────────────────

const passwordSchema = z.string().min(1).max(200);

export async function loginAction(
  password: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isAdminConfigured()) {
    return {
      ok: false,
      error:
        'Admin is not configured for this deployment. Set ADMIN_PASSWORD_HASH and ADMIN_SESSION_SECRET.'
    };
  }

  // Rate limit applies in production only. Dev iteration shouldn't get
  // throttled out by a stuck input.
  if (!isDevAdminBypass()) {
    const ip = await getClientIp();
    const rl = await adminLoginLimiter.check(ip);
    if (!rl.allowed) {
      logger.warn({ ip, retryAfterMs: rl.retryAfterMs }, 'admin: login rate limit hit');
      return {
        ok: false,
        error: 'Too many sign-in attempts. Try again in a few minutes.'
      };
    }
  }

  // Dev: any non-empty password (or empty — we set one client-side below)
  // grants access. Cookie presence is the only check needed for local work.
  const candidate = isDevAdminBypass() ? password || 'dev-bypass' : password;

  const parsed = passwordSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid credentials.' };
  }

  const ok = await verifyAdminPassword(parsed.data);
  if (!ok) {
    return { ok: false, error: 'Invalid credentials.' };
  }

  const token = await createAdminToken();
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 7
  });
  return { ok: true };
}

/**
 * Dev-only one-click login used by the floating Admin launcher on the
 * storefront. Skips the password form entirely. Throws in production.
 */
export async function devLoginAction(): Promise<{ ok: boolean }> {
  if (!isDevAdminBypass()) {
    return { ok: false };
  }
  const token = await createAdminToken();
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: false,
    maxAge: 60 * 60 * 24 * 7
  });
  return { ok: true };
}

export async function logoutAction(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect('/admin/login');
}

// ── revalidation helpers ────────────────────────────────────────────────

const COLLECTION_HANDLES = ['everyday-gold', 'bridal-gold', 'lab-diamond', 'silver'];

function revalidatePublic() {
  revalidatePath('/', 'layout');
  revalidatePath('/shop');
  for (const h of COLLECTION_HANDLES) {
    revalidatePath(`/shop/${h}`);
  }
}

function revalidateProduct(handle: string) {
  revalidatePath(`/product/${handle}`);
  revalidatePath('/shop');
}

// ── image upload ─────────────────────────────────────────────────────────

const uploadPrefixSchema = z
  .string()
  .max(40)
  .regex(/^[a-z0-9-]*$/i, 'Prefix may only contain letters, digits, and hyphens.')
  .optional();

export async function uploadImageAction(
  formData: FormData
): Promise<{ url?: string; error?: string }> {
  const actor = await requireAdmin();

  const ip = await getClientIp();
  const rl = await adminUploadLimiter.check(ip);
  if (!rl.allowed) {
    return { error: 'Upload rate limit reached. Try again in an hour.' };
  }

  const file = formData.get('file');
  if (!(file instanceof File)) return { error: 'No file provided.' };

  const prefixRaw = formData.get('prefix');
  const prefixParsed = uploadPrefixSchema.safeParse(
    typeof prefixRaw === 'string' ? prefixRaw : undefined
  );
  if (!prefixParsed.success) {
    return { error: 'Prefix may only contain letters, digits, and hyphens.' };
  }

  try {
    const validated = await validateImageUpload(file);
    const prefix = prefixParsed.data || 'img';
    const url = await saveUploadBytes(validated.bytes, validated.ext, prefix);
    await logAdminAction({
      actor,
      action: 'upload_image',
      target: `media:${url}`,
      diff: { bytes: validated.bytes.length, prefix },
    });
    return { url };
  } catch (err) {
    if (err instanceof UploadValidationError) {
      return { error: err.message };
    }
    logger.error({ err }, 'admin: upload unexpected error');
    return { error: 'Upload failed. Please try again.' };
  }
}

// ── products ───────────────────────────────────────────────────────────

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

const collectionKeySchema = z.enum([
  'everyday-gold',
  'bridal-gold',
  'lab-diamond',
  'silver'
]);

const handleSchema = z
  .string()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9-]+$/, 'Handle may only contain lowercase letters, digits, and hyphens.');

const relativeImageUrl = z
  .string()
  .max(300)
  .refine(
    (v) => v === '' || /^(\/uploads\/|https:\/\/)/.test(v),
    'Image URL must be either an /uploads/ path or an https URL.'
  );

const specSchema = z.object({
  label: z.string().max(80),
  value: z.string().max(200)
});

const productSchema = z.object({
  id: z.string().max(80).optional(),
  name: z.string().min(1).max(120),
  collection: z.string().min(1).max(120),
  collectionKey: collectionKeySchema,
  price: z.coerce.number().nonnegative().max(100_000_000),
  description: z.string().max(5000).default(''),
  coverImage: relativeImageUrl.default(''),
  images: z.array(relativeImageUrl).max(20).default([]),
  specs: z.array(specSchema).max(40).default([]),
  sizes: z.array(z.string().max(40)).max(20).default([]),
  signature: z.coerce.boolean().default(false),
  related: z.array(handleSchema).max(20).default([])
});

export type ProductInput = z.input<typeof productSchema>;

export async function saveProductAction(
  input: ProductInput
): Promise<{ ok: boolean; id: string; error?: string }> {
  const actor = await requireAdmin();
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      id: '',
      error: parsed.error.issues[0]?.message ?? 'Invalid product input.'
    };
  }
  const v = parsed.data;
  const id = v.id?.trim() || slugify(v.name);
  if (!handleSchema.safeParse(id).success) {
    return { ok: false, id: '', error: 'Invalid product handle.' };
  }

  const data = await readCms();
  const existing = data.products.find((p) => p.id === id);

  const product: CmsProduct = {
    id,
    name: v.name.trim(),
    collection: v.collection,
    collectionKey: v.collectionKey,
    price: v.price,
    description: v.description,
    coverImage: v.coverImage,
    images: v.images,
    specs: v.specs.filter((s) => s.label.trim() || s.value.trim()),
    sizes: v.sizes.filter((s) => s.trim()),
    signature: v.signature,
    related: v.related,
    createdAt: existing?.createdAt ?? new Date().toISOString()
  };

  await updateCms((d) => ({
    ...d,
    products: existing
      ? d.products.map((p) => (p.id === id ? product : p))
      : [product, ...d.products]
  }));
  revalidateProduct(id);
  await logAdminAction({
    actor,
    action: 'save_product',
    target: `product:${parsed.data.id ?? id}`,
    diff: { name: parsed.data.name },
  });
  return { ok: true, id };
}

export async function deleteProductAction(id: string): Promise<void> {
  const actor = await requireAdmin();
  const parsed = handleSchema.safeParse(id);
  if (!parsed.success) throw new Error('Invalid product handle.');
  await updateCms((d) => ({
    ...d,
    products: d.products.filter((p) => p.id !== parsed.data)
  }));
  revalidateProduct(parsed.data);
  await logAdminAction({
    actor,
    action: 'delete_product',
    target: `product:${parsed.data}`,
    diff: null,
  });
}

// ── site content (whole-list saves keep the editors simple) ──────────────

const relativeHref = z
  .string()
  .max(300)
  .refine(
    (v) => v.startsWith('/') || v.startsWith('mailto:') || v.startsWith('tel:'),
    'Must be a relative path or mailto:/tel: URI.'
  );

const heroSchema = z.object({
  label: z.string().max(120),
  titleLines: z.array(z.string().max(200)).max(6),
  primaryCtaText: z.string().max(80),
  primaryCtaHref: relativeHref,
  secondaryCtaText: z.string().max(80),
  secondaryCtaHref: relativeHref,
  backgroundImage: relativeImageUrl
});

const journalSchema = z.object({
  id: z.string().max(80),
  tag: z.string().max(80),
  read: z.string().max(40),
  image: relativeImageUrl,
  title: z.string().max(200),
  excerpt: z.string().max(800)
});

const testimonialSchema = z.object({
  id: z.string().max(80),
  quote: z.string().max(1000),
  name: z.string().max(120),
  context: z.string().max(200),
  avatar: relativeImageUrl,
  rating: z.number().int().min(1).max(5).optional()
});

const collectionCardSchema = z.object({
  key: collectionKeySchema,
  eyebrow: z.string().max(40),
  titleHtml: z.string().max(200),
  ctaText: z.string().max(80),
  href: relativeHref,
  image: relativeImageUrl
});

const trustItemSchema = z.object({
  id: z.string().max(80),
  title: z.string().max(120),
  body: z.string().max(400)
});

const metalPricesSchema = z.object({
  gold24: z.coerce.number().nonnegative().max(1_000_000),
  gold22: z.coerce.number().nonnegative().max(1_000_000),
  gold18: z.coerce.number().nonnegative().max(1_000_000),
  silver: z.coerce.number().nonnegative().max(1_000_000),
  show: z.coerce.boolean()
});

function firstIssue(parsed: { error: z.ZodError }): string {
  return parsed.error.issues[0]?.message ?? 'Invalid input.';
}

export async function saveHeroAction(hero: CmsHero): Promise<void> {
  const actor = await requireAdmin();
  const parsed = heroSchema.safeParse(hero);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, hero: parsed.data }));
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_hero',
    target: 'hero',
    diff: { titleLines: parsed.data.titleLines },
  });
}

export async function saveJournalsAction(journals: CmsJournal[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = z.array(journalSchema).max(20).safeParse(journals);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, journals: parsed.data }));
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_journals',
    target: 'journals',
    diff: { count: parsed.data.length },
  });
}

export async function saveTestimonialsAction(
  testimonials: CmsTestimonial[]
): Promise<void> {
  const actor = await requireAdmin();
  const parsed = z.array(testimonialSchema).max(20).safeParse(testimonials);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, testimonials: parsed.data }));
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_testimonials',
    target: 'testimonials',
    diff: { count: parsed.data.length },
  });
}

export async function saveCollectionsAction(
  collections: CmsCollectionCard[]
): Promise<void> {
  const actor = await requireAdmin();
  const parsed = z.array(collectionCardSchema).max(8).safeParse(collections);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, collections: parsed.data }));
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_collections',
    target: 'collections',
    diff: { count: parsed.data.length },
  });
}

export async function saveTrustAction(trust: CmsTrustItem[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = z.array(trustItemSchema).max(8).safeParse(trust);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, trust: parsed.data }));
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_trust',
    target: 'trust',
    diff: { count: parsed.data.length },
  });
}

export async function saveMetalPricesAction(
  prices: Omit<CmsMetalPrices, 'updatedAt'>
): Promise<void> {
  const actor = await requireAdmin();
  const parsed = metalPricesSchema.safeParse(prices);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({
    ...d,
    metalPrices: { ...parsed.data, updatedAt: new Date().toISOString() }
  }));
  revalidatePath('/', 'layout');
  await logAdminAction({
    actor,
    action: 'save_metal_prices',
    target: 'metal-prices',
    diff: { gold22: parsed.data.gold22, silver: parsed.data.silver },
  });
}

// ── banners ──────────────────────────────────────────────────────────────

const bannerSlotEnum = z.enum([
  'announce',
  'home-pre-hero',
  'plp-top',
  'pdp-mid',
  'cart-upsell',
  'footer-pre'
]);

const bannerSchema = z.object({
  id: z.string().min(1).max(80),
  slot: bannerSlotEnum,
  enabled: z.coerce.boolean(),
  validFrom: z.string().datetime().nullable(),
  validUntil: z.string().datetime().nullable(),
  variant: z.enum(['minimal', 'rich', 'image']),
  eyebrow: z.string().max(120),
  titleHtml: z.string().max(400),
  body: z.string().max(600),
  ctaText: z.string().max(80),
  ctaHref: relativeHref,
  image: relativeImageUrl.optional(),
  textColor: z.enum(['navy', 'cream', 'gold-soft', 'ink']),
  surface: z.enum(['cream', 'ivory', 'navy', 'navy-deep', 'gold']),
  collectionKey: collectionKeySchema.nullable().optional()
});

export async function saveBannersAction(banners: CmsBanner[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = z.array(bannerSchema).max(60).safeParse(banners);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, banners: parsed.data as CmsBanner[] }));
  revalidatePath('/', 'layout');
  await logAdminAction({
    actor,
    action: 'save_banners',
    target: 'banners',
    diff: { count: parsed.data.length },
  });
}

// ── Stage B: editorial surfaces ───────────────────────────────────────

export async function saveEditsAction(edits: CmsEdit[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = editsSchema.safeParse(edits);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, edits: parsed.data as CmsEdit[] }));
  revalidatePath('/');
  revalidatePath('/edits');
  await logAdminAction({
    actor,
    action: 'save_edits',
    target: 'edits',
    diff: { count: parsed.data.length },
  });
}

export async function savePoliciesAction(policies: CmsPolicy[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = policiesSchema.safeParse(policies);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, policies: parsed.data as CmsPolicy[] }));
  revalidatePath('/', 'layout');
  await logAdminAction({
    actor,
    action: 'save_policies',
    target: 'policies',
    diff: { count: parsed.data.length },
  });
}

export async function saveFaqAction(entries: CmsFaqEntry[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = faqSchema.safeParse(entries);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, faq: parsed.data as CmsFaqEntry[] }));
  revalidatePath('/faq');
  await logAdminAction({
    actor,
    action: 'save_faq',
    target: 'faq',
    diff: { count: parsed.data.length },
  });
}

export async function saveAtelierAction(atelier: CmsAtelier): Promise<void> {
  const actor = await requireAdmin();
  const parsed = atelierSchema.safeParse(atelier);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, atelier: parsed.data as CmsAtelier }));
  revalidatePath('/atelier');
  revalidatePath('/', 'layout');
  await logAdminAction({
    actor,
    action: 'save_atelier',
    target: 'atelier',
    diff: { flagshipAddress: parsed.data.flagshipAddress },
  });
}

export async function saveMaisonAction(maison: CmsMaison): Promise<void> {
  const actor = await requireAdmin();
  const parsed = maisonSchema.safeParse(maison);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, maison: parsed.data as CmsMaison }));
  revalidatePath('/maison');
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_maison',
    target: 'maison',
    diff: { founderName: parsed.data.founderName },
  });
}

export async function saveCareAction(topics: CmsCareTopic[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = careSchema.safeParse(topics);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, care: parsed.data as CmsCareTopic[] }));
  revalidatePath('/care');
  await logAdminAction({
    actor,
    action: 'save_care',
    target: 'care',
    diff: { count: parsed.data.length },
  });
}

export async function savePressAction(press: CmsPress): Promise<void> {
  const actor = await requireAdmin();
  const parsed = pressSchema.safeParse(press);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, press: parsed.data as CmsPress }));
  revalidatePath('/press');
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_press',
    target: 'press',
    diff: {
      outlets: parsed.data.outlets.length,
      features: parsed.data.features.length,
    },
  });
}

export async function saveArticlesAction(articles: CmsJournalArticle[]): Promise<void> {
  const actor = await requireAdmin();
  const parsed = journalArticlesSchema.safeParse(articles);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  await updateCms((d) => ({ ...d, articles: parsed.data as CmsJournalArticle[] }));
  revalidatePath('/journal');
  revalidatePath('/');
  await logAdminAction({
    actor,
    action: 'save_articles',
    target: 'articles',
    diff: { count: parsed.data.length },
  });
}

// ── Stage B: media library delete action ─────────────────────────────

import { deleteMedia } from '@/lib/cms/media';

const mediaPathSchema = z.string().min(1).max(512);

export async function deleteMediaAction(path: string): Promise<void> {
  const actor = await requireAdmin('owner');
  if (!isDevAdminBypass()) {
    const ip = await getClientIp();
    const rl = await adminDeleteLimiter.check(ip);
    if (!rl.allowed) {
      throw new Error('Delete rate limit reached. Try again in an hour.');
    }
  }
  const parsed = mediaPathSchema.safeParse(path);
  if (!parsed.success) throw new Error('invalid path');
  await deleteMedia(parsed.data);
  revalidatePath('/admin/media');
  await logAdminAction({
    actor,
    action: 'delete_media',
    target: `media:${parsed.data}`,
    diff: null,
  });
}

// ── Stage C: CMS restore from history ────────────────────────────────

import { getHistoryVersion } from '@/lib/cms/history';

const restoreVersionSchema = z.number().int().positive();

export async function restoreCmsVersionAction(version: number): Promise<void> {
  const actor = await requireAdmin('owner');
  const parsed = restoreVersionSchema.safeParse(version);
  if (!parsed.success) throw new Error('Invalid version.');
  const snapshot = await getHistoryVersion(parsed.data);
  if (!snapshot) throw new Error('Version not found.');
  await updateCms(() => snapshot.data);
  revalidatePath('/', 'layout');
  await logAdminAction({
    actor,
    action: 'restore_cms',
    target: `version:${parsed.data}`,
    diff: { restoredVersion: parsed.data },
  });
}
