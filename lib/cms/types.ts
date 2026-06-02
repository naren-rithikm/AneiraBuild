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

export type CmsData = {
  products: CmsProduct[];
  hero: CmsHero | null;
  journals: CmsJournal[] | null;
  testimonials: CmsTestimonial[] | null;
  collections: CmsCollectionCard[] | null;
  trust: CmsTrustItem[] | null;
  metalPrices: CmsMetalPrices | null;
};

export const EMPTY_CMS: CmsData = {
  products: [],
  hero: null,
  journals: null,
  testimonials: null,
  collections: null,
  trust: null,
  metalPrices: null
};

export const COLLECTION_OPTIONS: { key: CollectionKey; label: string }[] = [
  { key: 'everyday-gold', label: 'Everyday Gold' },
  { key: 'bridal-gold', label: 'Bridal Gold' },
  { key: 'lab-diamond', label: 'Lab-Grown Diamonds' },
  { key: 'silver', label: 'Silver' }
];
