import 'server-only';
import { readCms } from './store';
import type {
  CmsCollectionCard,
  CmsHero,
  CmsJournal,
  CmsMetalPrices,
  CmsTestimonial,
  CmsTrustItem
} from './types';

/**
 * Public content readers. Each returns the admin-edited value when present
 * AND non-empty, otherwise the original hard-coded default — so the site is
 * unchanged on a fresh CMS until something is intentionally edited.
 *
 * The "non-empty" treatment matters because `EMPTY_CMS` / a Supabase row
 * could carry an empty array (`journals: []`) that is technically present
 * but visually equivalent to "not set." We treat both as "fall back to
 * defaults" so the site never renders an empty grid.
 */

export const DEFAULT_HERO: CmsHero = {
  label: 'Since 1986 · Chennai',
  titleLines: ['A quiet', 'language of luxury.'],
  primaryCtaText: 'Explore the Collection',
  primaryCtaHref: '/shop',
  secondaryCtaText: 'Our Story',
  secondaryCtaHref: '/#story',
  backgroundImage: ''
};

export const DEFAULT_JOURNALS: CmsJournal[] = [
  {
    id: 'bridal-layering',
    tag: 'Bridal Guide',
    read: '12 min read',
    image:
      'https://images.unsplash.com/photo-1605100804763-247f67b3557e?w=1000&q=80&auto=format&fit=crop',
    title: 'How to layer lightweight gold for the modern wedding day.',
    excerpt:
      "Why the heaviest haar isn't always the right one — a stylist's breakdown of layering, lightness, and what the camera actually loves."
  },
  {
    id: 'labgrown-vs-mined',
    tag: 'Diamond Education',
    read: '8 min read',
    image:
      'https://images.unsplash.com/photo-1535632787350-4e68ef0ac584?w=1000&q=80&auto=format&fit=crop',
    title: 'Lab-grown vs mined: a clear-eyed comparison.',
    excerpt:
      "A plain-language guide to what's the same, what's different, and what the difference actually means for your ring."
  },
  {
    id: 'monthly-ritual',
    tag: 'Jewellery Care',
    read: '6 min read',
    image:
      'https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=1000&q=80&auto=format&fit=crop',
    title: 'The five-minute monthly ritual every gold piece needs.',
    excerpt:
      "A simple, atelier-tested cleaning routine that keeps gold luminous and silver tarnish-free — using what's already in your kitchen."
  }
];

export const DEFAULT_TESTIMONIALS: CmsTestimonial[] = [
  {
    id: 't1',
    quote:
      "My wedding choker was unlike anything I'd seen anywhere else in Chennai — and the team made the entire process feel intimate, never transactional. Three jewellers told me to come here. I see why.",
    avatar:
      'https://images.unsplash.com/photo-1554151228-14d9def656e4?w=200&q=80&auto=format&fit=crop',
    name: 'Anika R.',
    context: 'Bridal Choker · 2024'
  },
  {
    id: 't2',
    quote:
      'Switched to lab-grown for our anniversary band and got a noticeably better stone for less money. The IGI report was in the box, the explanation was patient, the ring is gorgeous.',
    avatar:
      'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=200&q=80&auto=format&fit=crop',
    name: 'Karthik & Meera S.',
    context: 'Lab-Grown Anniversary Band'
  },
  {
    id: 't3',
    quote:
      "Ordered the Ila stack at 11am, delivered the same evening, gift-boxed and immaculate. My mother thought I'd flown to Chennai. Quietly the most thoughtful jewellery house in the city.",
    avatar:
      'https://images.unsplash.com/photo-1502823403499-6ccfcf4fb453?w=200&q=80&auto=format&fit=crop',
    name: 'Divya N.',
    context: 'Everyday Gold · Same-day delivery'
  }
];

export const DEFAULT_COLLECTIONS: CmsCollectionCard[] = [
  {
    key: 'everyday-gold',
    eyebrow: 'No. 01',
    titleHtml: '<em>Everyday</em> Gold',
    ctaText: 'Shop Everyday',
    href: '/shop/everyday-gold',
    image:
      'https://images.unsplash.com/photo-1605100804763-247f67b3557e?w=1400&q=80&auto=format&fit=crop'
  },
  {
    key: 'bridal-gold',
    eyebrow: 'No. 02',
    titleHtml: '<em>Bridal</em> Lightweight',
    ctaText: 'Shop Bridal',
    href: '/shop/bridal-gold',
    image:
      'https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=1400&q=80&auto=format&fit=crop'
  },
  {
    key: 'lab-diamond',
    eyebrow: 'No. 03',
    titleHtml: '<em>Lab-Grown</em> Diamonds',
    ctaText: 'Shop Diamonds',
    href: '/shop/lab-diamond',
    image:
      'https://images.unsplash.com/photo-1535632787350-4e68ef0ac584?w=1400&q=80&auto=format&fit=crop'
  },
  {
    key: 'silver',
    eyebrow: 'No. 04',
    titleHtml: '<em>92.5</em> Silver',
    ctaText: 'Shop Silver',
    href: '/shop/silver',
    image:
      'https://images.unsplash.com/photo-1602173574767-37ac01994b2a?w=1400&q=80&auto=format&fit=crop'
  }
];

export const DEFAULT_TRUST: CmsTrustItem[] = [
  { id: 'bis', title: 'BIS Hallmarked', body: 'Every gold gram government-certified for purity.' },
  {
    id: 'igi',
    title: 'IGI & GIA Certified',
    body: 'Every diamond above 0.30ct independently graded.'
  },
  {
    id: 'buyback',
    title: 'Lifetime Buyback',
    body: 'Trade in any piece toward a new purchase at fair value.'
  },
  {
    id: 'delivery',
    title: 'Same-Day Delivery',
    body: 'Complimentary within Chennai, ordered before 2 PM.'
  }
];

function nonEmpty<T>(value: T[] | null | undefined): T[] | null {
  if (!value || value.length === 0) return null;
  return value;
}

function nonEmptyHero(value: CmsHero | null): CmsHero | null {
  if (!value) return null;
  // A hero that has no title lines is effectively unset; fall back.
  if (!value.titleLines || value.titleLines.length === 0) return null;
  return value;
}

export async function getHero(): Promise<CmsHero> {
  return nonEmptyHero((await readCms()).hero) ?? DEFAULT_HERO;
}
export async function getJournals(): Promise<CmsJournal[]> {
  return nonEmpty((await readCms()).journals) ?? DEFAULT_JOURNALS;
}
export async function getTestimonials(): Promise<CmsTestimonial[]> {
  return nonEmpty((await readCms()).testimonials) ?? DEFAULT_TESTIMONIALS;
}
export async function getCollections(): Promise<CmsCollectionCard[]> {
  return nonEmpty((await readCms()).collections) ?? DEFAULT_COLLECTIONS;
}
export async function getTrust(): Promise<CmsTrustItem[]> {
  return nonEmpty((await readCms()).trust) ?? DEFAULT_TRUST;
}
export async function getMetalPrices(): Promise<CmsMetalPrices | null> {
  return (await readCms()).metalPrices ?? null;
}
