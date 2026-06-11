/**
 * CMS content shapes. These power the custom /admin panel and are stored in a
 * local JSON file (lib/cms/store.ts). Products created here are layered on top
 * of the existing catalog (static seed in dev, Shopify in prod) and can later
 * be published to Shopify via the Admin API — see the `shopify` seam noted in
 * actions/admin.ts.
 */

export type CmsSpec = { label: string; value: string };

export type CollectionKey =
  | 'everyday-gold'
  | 'bridal-gold'
  | 'lab-diamond'
  | 'silver';

export type CmsProduct = {
  id: string; // url handle, e.g. "shimmery-classic-band"
  name: string;
  collection: string; // display label, e.g. "Lab-Grown Diamonds"
  collectionKey: CollectionKey;
  price: number; // rupees
  description: string;
  /** Cover image is always the first entry; `images` holds the full gallery. */
  coverImage: string;
  images: string[];
  specs: CmsSpec[];
  sizes: string[];
  /** Show in the homepage "Signature Pieces" grid. */
  signature: boolean;
  /** Handles of related products. */
  related: string[];
  createdAt: string;
};

export type CmsHero = {
  label: string; // "Since 1986 · Chennai"
  titleLines: string[]; // ["A quiet", "language of luxury."]
  primaryCtaText: string;
  primaryCtaHref: string;
  secondaryCtaText: string;
  secondaryCtaHref: string;
  backgroundImage: string;
};

export type CmsJournal = {
  id: string;
  tag: string;
  read: string; // "8 min read"
  image: string;
  title: string;
  excerpt: string;
};

export type CmsTestimonial = {
  id: string;
  quote: string;
  name: string;
  context: string;
  avatar: string;
  /** 1–5. Optional — older entries may lack this. */
  rating?: number;
};

export type CmsCollectionCard = {
  key: CollectionKey;
  eyebrow: string; // "No. 01"
  titleHtml: string; // "<em>Everyday</em> Gold"
  ctaText: string; // "Shop Everyday"
  href: string; // "/shop/everyday-gold"
  image: string;
};

export type CmsTrustItem = {
  id: string;
  title: string;
  body: string;
};

export type CmsMetalPrices = {
  gold24: number; // ₹ per gram
  gold22: number;
  gold18: number;
  silver: number; // ₹ per gram
  updatedAt: string;
  show: boolean; // toggle the public rate bar
};

/**
 * Merchandising banner slots. The site renders these by reading
 * `cms.banners` and matching on `slot`. Multiple banners per slot are
 * supported — `BannerSlot` picks the first one whose `enabled` is true
 * and whose date window covers `now`.
 *
 * Slot semantics:
 *   announce       — sticky top bar above the nav, site-wide. Dismissible.
 *   home-pre-hero  — between the announcement bar and the hero on `/`.
 *   plp-top        — above the product grid on `/shop` and `/shop/[filter]`.
 *   pdp-mid        — between PDP specs/accordion and related products.
 *   cart-upsell    — inside the cart drawer, below the lines.
 *   footer-pre     — between the last storefront section and the footer.
 */
export type BannerSlot =
  | 'announce'
  | 'home-pre-hero'
  | 'plp-top'
  | 'pdp-mid'
  | 'cart-upsell'
  | 'footer-pre';

export const BANNER_SLOTS: BannerSlot[] = [
  'announce',
  'home-pre-hero',
  'plp-top',
  'pdp-mid',
  'cart-upsell',
  'footer-pre'
];

export type BannerVariant = 'minimal' | 'rich' | 'image';
export type BannerSurface = 'cream' | 'ivory' | 'navy' | 'navy-deep' | 'gold';
export type BannerTextColor = 'navy' | 'cream' | 'gold-soft' | 'ink';

export type CmsBanner = {
  id: string;
  slot: BannerSlot;
  enabled: boolean;
  /** ISO timestamp. Null means "valid since forever". */
  validFrom: string | null;
  /** ISO timestamp. Null means "no end date". */
  validUntil: string | null;
  variant: BannerVariant;
  eyebrow: string;
  titleHtml: string;
  body: string;
  ctaText: string;
  ctaHref: string;
  /** Only used by variant === 'image'. */
  image?: string;
  textColor: BannerTextColor;
  surface: BannerSurface;
  /** Optional collection filter for `plp-top` — empty means show on every PLP. */
  collectionKey?: CollectionKey | null;
};

// ───────────────────────────────────────────────────────────────────
// Stage B — extended content types (editorial surfaces)
// ───────────────────────────────────────────────────────────────────

/**
 * Editorial "edits" — short-form merchandising stories. Title +
 * eyebrow + hero image + body + a curated list of product handles.
 * Date window for seasonal campaigns.
 */
export type CmsEdit = {
  id: string;
  slug: string;
  title: string;
  eyebrow: string;
  heroImage: string;
  /** Rich HTML, sanitized via cleanCmsHtml on the storefront. */
  body: string;
  /** Product handles, in display order. */
  pieces: string[];
  validFrom: string | null;
  validUntil: string | null;
  enabled: boolean;
};

export type CmsPolicySlug =
  | 'privacy'
  | 'terms'
  | 'returns'
  | 'shipping'
  | 'refund'
  | 'cookies';

/**
 * Legal / commerce policies. Stored as a fixed-shape array, one entry
 * per slug. Editors update bodyHtml + lastUpdated; everything else is
 * structural.
 */
export type CmsPolicy = {
  slug: CmsPolicySlug;
  title: string;
  lastUpdated: string;
  bodyHtml: string;
};

export type CmsFaqCategory =
  | 'bridal'
  | 'lab-grown'
  | 'sizing'
  | 'care'
  | 'shipping'
  | 'returns'
  | 'custom';

export type CmsFaqEntry = {
  id: string;
  category: CmsFaqCategory;
  question: string;
  answerHtml: string;
  /** Lower = earlier in the rendered list. */
  order: number;
  enabled: boolean;
};

export type CmsAtelierHours = { day: string; hours: string };

export type CmsAtelier = {
  flagshipAddress: string;
  /** Safe iframe src (Google Maps embed URL). Validated server-side. */
  flagshipMapEmbed: string;
  hours: CmsAtelierHours[];
  phone: string;
  whatsapp: string;
  email: string;
  bookingNote: string;
  travelOptions: {
    inStore: boolean;
    videoCall: boolean;
    homeVisit: boolean;
    homeVisitNote: string;
  };
};

export type CmsMaisonTimelineEntry = {
  year: string;
  title: string;
  body: string;
};

export type CmsMaisonCraftsman = {
  name: string;
  role: string;
  image: string;
  tenure: string;
};

export type CmsMaison = {
  intro: string;
  founderName: string;
  founderQuote: string;
  founderImage: string;
  timeline: CmsMaisonTimelineEntry[];
  craftsmen: CmsMaisonCraftsman[];
};

export type CmsCareSlug = 'gold' | 'silver' | 'lab-grown' | 'pearls' | 'hallmark';

export type CmsCareTopic = {
  id: string;
  slug: CmsCareSlug;
  title: string;
  excerpt: string;
  bodyHtml: string;
  image: string;
};

export type CmsPressOutlet = {
  name: string;
  logo: string;
  href: string;
};

export type CmsPressFeature = {
  id: string;
  outlet: string;
  date: string;
  title: string;
  href: string;
  quote: string;
};

export type CmsPress = {
  outlets: CmsPressOutlet[];
  features: CmsPressFeature[];
};

/**
 * Long-form journal article. Layered on top of the existing
 * homepage CmsJournal cards — the cards are previews; articles are the
 * full body.
 */
export type CmsJournalArticle = {
  id: string;
  slug: string;
  tag: string;
  read: string;
  image: string;
  title: string;
  excerpt: string;
  bodyHtml: string;
  author: string;
  /** ISO date. */
  publishedAt: string;
  pullquote?: string;
  relatedSlugs?: string[];
  enabled: boolean;
};

export type CmsData = {
  products: CmsProduct[];
  hero: CmsHero | null;
  journals: CmsJournal[] | null;
  testimonials: CmsTestimonial[] | null;
  collections: CmsCollectionCard[] | null;
  trust: CmsTrustItem[] | null;
  metalPrices: CmsMetalPrices | null;
  banners: CmsBanner[] | null;
  edits: CmsEdit[] | null;
  policies: CmsPolicy[] | null;
  faq: CmsFaqEntry[] | null;
  atelier: CmsAtelier | null;
  maison: CmsMaison | null;
  care: CmsCareTopic[] | null;
  press: CmsPress | null;
  articles: CmsJournalArticle[] | null;
};

export const EMPTY_CMS: CmsData = {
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

export const COLLECTION_OPTIONS: { key: CollectionKey; label: string }[] = [
  { key: 'everyday-gold', label: 'Everyday Gold' },
  { key: 'bridal-gold', label: 'Bridal Gold' },
  { key: 'lab-diamond', label: 'Lab-Grown Diamonds' },
  { key: 'silver', label: 'Silver' }
];
