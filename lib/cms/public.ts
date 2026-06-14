import 'server-only';
import { readCms } from './store';
import type {
  CmsAtelier,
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
  CmsPolicySlug,
  CmsPress,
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
  // Brand-appropriate Unsplash hero — a close-up of jewellery in soft natural light.
  // Width param keeps payload reasonable; next/image generates AVIF/WebP automatically.
  backgroundImage:
    'https://images.unsplash.com/photo-1602173574767-37ac01994b2a?w=2000&q=80&auto=format&fit=crop'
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

// ───────────────────────────────────────────────────────────────────
// Stage D — editorial readers
// ───────────────────────────────────────────────────────────────────

// ── Editorial edits (seasonal campaigns) ───────────────────────────

export const DEFAULT_EDITS: CmsEdit[] = [
  {
    id: 'monsoon-2026',
    slug: 'monsoon-2026',
    title: 'Monsoon, in gold.',
    eyebrow: 'EDIT NO. 03',
    heroImage:
      'https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=1600&q=80&auto=format&fit=crop',
    body: '<p>The monsoon brings a softness to gold. Pieces that catch the grey light without competing with it — slim chains, rain-coloured pearls, a single ruby. Hand-finished by master artisans, ready in seven days.</p>',
    pieces: ['ruby-necklace', 'pink-fantasy'],
    validFrom: null,
    validUntil: null,
    enabled: true
  }
];

export async function getEdits(): Promise<CmsEdit[]> {
  return nonEmpty((await readCms()).edits) ?? DEFAULT_EDITS;
}

export async function getEdit(slug: string): Promise<CmsEdit | null> {
  const all = await getEdits();
  return all.find((e) => e.slug === slug && e.enabled !== false) ?? null;
}

// ── Journal articles (long-form) ───────────────────────────────────

export const DEFAULT_ARTICLES: CmsJournalArticle[] = [
  {
    id: 'why-22kt',
    slug: 'why-22kt-gold',
    tag: 'Heritage',
    read: '6 min read',
    image:
      'https://images.unsplash.com/photo-1605100804763-247f67b3557e?w=1600&q=80&auto=format&fit=crop',
    title: 'Why 22kt gold is the heart of South Indian jewellery',
    excerpt:
      "A grandmother's thaali, a wedding kasu mala, a baby's first kappu — 22kt has been the metal of every milestone in our part of the world.",
    bodyHtml:
      "<p>For a thousand years, gold has been weighed in our part of the world by its purity — not its price. 22kt — twenty-two parts gold to two parts strengthening alloy — is the standard our grandmothers stocked, our mothers wore, our daughters inherit.</p><p>This isn't nostalgia. It's metallurgy meeting tradition.</p>",
    author: 'Aneira Atelier',
    publishedAt: '2026-06-01T00:00:00.000Z',
    pullquote: 'Gold is weighed by purity, not by price.',
    relatedSlugs: ['handcraft-still-matters'],
    enabled: true
  },
  {
    id: 'handcraft-still-matters',
    slug: 'handcraft-still-matters',
    tag: 'Craft',
    read: '8 min read',
    image:
      'https://images.unsplash.com/photo-1535632787350-4e68ef0ac584?w=1600&q=80&auto=format&fit=crop',
    title: 'Why handcraft still matters in a CAD-rendered world',
    excerpt:
      'A machine can cut a perfect curve. A hand can cut the curve that catches the morning light — and knows why.',
    bodyHtml:
      '<p>Twenty years ago, every piece at Lalitha Thanga Maaligai began the same way: a sketch, a hammer, a cup of filter coffee, and a master artisan named Ravi who had been doing this since he was fourteen.</p>',
    author: 'Aneira Atelier',
    publishedAt: '2026-05-20T00:00:00.000Z',
    enabled: true
  }
];

export async function getJournalArticles(): Promise<CmsJournalArticle[]> {
  return nonEmpty((await readCms()).articles) ?? DEFAULT_ARTICLES;
}

export async function getJournalArticle(slug: string): Promise<CmsJournalArticle | null> {
  const all = await getJournalArticles();
  return all.find((a) => a.slug === slug && a.enabled !== false) ?? null;
}

// ── Atelier (flagship contact + booking info) ──────────────────────

export const DEFAULT_ATELIER: CmsAtelier = {
  flagshipAddress:
    'Lalitha Thanga Maaligai\nNo. 11, Adambakkam Main Road\nChennai 600 088\nTamil Nadu, India',
  flagshipMapEmbed: '',
  hours: [
    { day: 'Mon–Sat', hours: '10:30 – 19:30' },
    { day: 'Sunday', hours: 'By appointment' }
  ],
  phone: '+91 90000 00000',
  whatsapp: '+91 90000 00000',
  email: 'hello@aneira.co',
  bookingNote:
    'Private viewings by appointment. Bridal consultations begin at our atelier; pieces can be brought to your home or hotel for second viewings, anywhere within 25 km of Chennai.',
  travelOptions: {
    inStore: true,
    videoCall: true,
    homeVisit: true,
    homeVisitNote: 'Within 25 km of Chennai. Minimum order value ₹3,00,000.'
  }
};

export async function getAtelier(): Promise<CmsAtelier> {
  return (await readCms()).atelier ?? DEFAULT_ATELIER;
}

// ── Maison (heritage page) ─────────────────────────────────────────

export const DEFAULT_MAISON: CmsMaison = {
  intro:
    'In 1986, in a small workshop in T Nagar, my grandmother Lalitha opened a jewellery store with one principle: only sell what you would wear yourself.',
  founderName: 'Lalitha Aravindan',
  founderQuote: 'A piece you love is a piece you wear. Anything else is in a box.',
  founderImage: '',
  timeline: [
    {
      year: '1986',
      title: 'Lalitha Thanga Maaligai opens in T Nagar',
      body: 'Single counter, 22kt gold only, every piece signed by the maker.'
    },
    {
      year: '1998',
      title: 'Flagship moves to Adambakkam',
      body: '120 sq ft to 1,200. Same principle.'
    },
    {
      year: '2018',
      title: 'Lab-grown diamonds introduced',
      body: 'IGI certification only. Bridal pieces gain a third option alongside mined.'
    },
    {
      year: '2026',
      title: 'Aneira launches',
      body: 'A modern, digital-first storefront for a family of master artisans now 40 years deep.'
    }
  ],
  craftsmen: [
    { name: 'Ravi', role: 'Master artisan, 22kt gold', tenure: '28 years with us', image: '' },
    { name: 'Selvi', role: 'Diamond setter', tenure: '14 years with us', image: '' }
  ]
};

export async function getMaison(): Promise<CmsMaison> {
  return (await readCms()).maison ?? DEFAULT_MAISON;
}

// ── Care (5 topics) ────────────────────────────────────────────────

export const DEFAULT_CARE: CmsCareTopic[] = [
  {
    id: 'care-gold',
    slug: 'gold',
    title: 'Caring for your 22kt gold',
    excerpt: "A weekly wipe, an annual visit. That's all.",
    bodyHtml:
      "<p>22kt gold doesn't tarnish — but it carries body oils and skin acidity. A weekly wipe with a soft cotton cloth keeps it bright. Once a year, bring it back to the atelier for a free ultrasonic clean.</p>",
    image: ''
  },
  {
    id: 'care-silver',
    slug: 'silver',
    title: 'Caring for 92.5 silver',
    excerpt: "Sterling silver tarnishes. Here's how to keep it bright.",
    bodyHtml:
      '<p>Store silver pieces in the small zip-pouch we include with every order. Avoid contact with perfume, sweat, and chlorinated water. A monthly polish with the included cloth restores the shine.</p>',
    image: ''
  },
  {
    id: 'care-lab-grown',
    slug: 'lab-grown',
    title: 'Lab-grown diamonds: same care, different conscience',
    excerpt: 'Physically identical to mined stones. Cared for the same way.',
    bodyHtml:
      '<p>Lab-grown diamonds have the same Mohs hardness (10) and the same optical brilliance as mined stones. Care the same way: warm water, mild soap, soft brush.</p>',
    image: ''
  },
  {
    id: 'care-pearls',
    slug: 'pearls',
    title: 'Pearls: the last thing you put on',
    excerpt: 'Perfume, hairspray, sunscreen — all dull pearls. Wear them last.',
    bodyHtml:
      '<p>Pearls are organic. Treat them like skin. Wipe gently after wear, store flat in a soft pouch, restring every two years.</p>',
    image: ''
  },
  {
    id: 'care-hallmark',
    slug: 'hallmark',
    title: 'Reading a BIS hallmark',
    excerpt:
      "Every gram of our gold carries a six-character BIS mark. Here's what each character means.",
    bodyHtml:
      '<p>The BIS hallmark on every Aneira gold piece tells you four things: BIS symbol, purity (750 for 18kt, 916 for 22kt), assay centre, jeweller code.</p>',
    image: ''
  }
];

export async function getCare(): Promise<CmsCareTopic[]> {
  return nonEmpty((await readCms()).care) ?? DEFAULT_CARE;
}

export async function getCareTopic(slug: string): Promise<CmsCareTopic | null> {
  const all = await getCare();
  return all.find((t) => t.slug === slug) ?? null;
}

// ── Press (outlets + features) ─────────────────────────────────────

export const DEFAULT_PRESS: CmsPress = {
  outlets: [],
  features: []
};

export async function getPress(): Promise<CmsPress> {
  return (await readCms()).press ?? DEFAULT_PRESS;
}

// ───────────────────────────────────────────────────────────────────
// Stage E — policies + FAQ
// ───────────────────────────────────────────────────────────────────

export const DEFAULT_POLICIES: CmsPolicy[] = [
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    lastUpdated: '2026-06-01',
    bodyHtml: `<p>Aneira (operated by Lalitha Thanga Maaligai, Chennai) collects only the data necessary to fulfil your order and improve your experience: name, email, phone, shipping address, and payment confirmation from our payment processor (Razorpay / Shopify Payments). We do NOT sell or share your data with third-party advertisers.</p><p>We retain order records for the statutory period required by Indian tax law. You can request deletion of your account by emailing <strong>hello@aneira.co</strong>.</p><p>This site uses essential cookies for shopping cart functionality and (with your consent) PostHog analytics for understanding how customers use the site. No marketing trackers without your explicit opt-in.</p>`
  },
  {
    slug: 'terms',
    title: 'Terms of Service',
    lastUpdated: '2026-06-01',
    bodyHtml: `<p>By placing an order with Aneira, you agree that all pieces are crafted by master artisans at Lalitha Thanga Maaligai, Chennai, and certified as described in the product listing. BIS hallmarks are mandatory on all 14kt+ gold pieces.</p><p>Prices are listed in Indian Rupees (₹) including GST. Custom orders require a 50% deposit and a 4-week production window.</p>`
  },
  {
    slug: 'returns',
    title: 'Returns & Exchange',
    lastUpdated: '2026-06-01',
    bodyHtml: `<p>Returns are accepted within 15 days of delivery, in the original packaging with all hallmarks intact. Custom-sized, engraved, or made-to-order pieces are non-returnable.</p><p>To initiate a return, email <strong>hello@aneira.co</strong> with your order number. Once we receive and verify the piece, refund to original payment method within 7-10 business days.</p>`
  },
  {
    slug: 'shipping',
    title: 'Shipping',
    lastUpdated: '2026-06-01',
    bodyHtml: `<p>Free insured shipping across India on orders above ₹50,000. Below that, a flat ₹150 shipping charge. Chennai pincodes (600001–600130) qualify for same-day local courier at ₹250.</p><p>All orders ship insured for the full declared value. You'll receive tracking via SMS + email within 24 hours of dispatch.</p>`
  },
  {
    slug: 'refund',
    title: 'Refund Policy',
    lastUpdated: '2026-06-01',
    bodyHtml: `<p>Refunds are processed within 7-10 business days of receiving a verified return. Refunds are issued to the original payment method (UPI, card, or bank transfer). Custom + made-to-order pieces are non-refundable.</p>`
  },
  {
    slug: 'cookies',
    title: 'Cookies',
    lastUpdated: '2026-06-01',
    bodyHtml: `<p>Essential cookies are used for cart functionality + admin login. Analytics cookies (PostHog) only after you accept the cookie banner. No third-party marketing cookies without explicit consent.</p>`
  }
];

export async function getPolicies(): Promise<CmsPolicy[]> {
  const cms = await readCms();
  return nonEmpty(cms.policies) ?? DEFAULT_POLICIES;
}

export async function getPolicy(slug: CmsPolicySlug): Promise<CmsPolicy | null> {
  const all = await getPolicies();
  return all.find((p) => p.slug === slug) ?? null;
}

export const DEFAULT_FAQ: CmsFaqEntry[] = [
  {
    id: 'f1',
    category: 'bridal',
    question: 'Can I see the piece before I buy?',
    answerHtml:
      '<p>Yes. Book an in-store viewing at our Chennai atelier, or a video-call viewing if you\'re elsewhere. <a href="/atelier/book">Book a viewing →</a></p>',
    order: 1,
    enabled: true
  },
  {
    id: 'f2',
    category: 'bridal',
    question: 'Do you offer custom bridal sets?',
    answerHtml:
      '<p>Yes. Custom bridal sets begin at ₹3,00,000 and take 4-6 weeks. Start with a sketch session at the atelier or over video call.</p>',
    order: 2,
    enabled: true
  },
  {
    id: 'f3',
    category: 'lab-grown',
    question: 'Are lab-grown diamonds real diamonds?',
    answerHtml:
      '<p>Chemically and optically identical to mined diamonds. Same hardness (Mohs 10), same fire, same certification (IGI / GIA). The only difference is origin: lab-grown stones are made in a few weeks in a lab; mined ones take billions of years underground. Both are real diamonds.</p>',
    order: 3,
    enabled: true
  },
  {
    id: 'f4',
    category: 'sizing',
    question: 'How do I know my ring size?',
    answerHtml:
      '<p>Visit the atelier for a precise mandrel sizing, or use the printable ring sizer at <strong>hello@aneira.co</strong>. Rings can be resized once free within the first 6 months.</p>',
    order: 4,
    enabled: true
  },
  {
    id: 'f5',
    category: 'care',
    question: 'How do I clean my piece at home?',
    answerHtml:
      '<p>Warm water, mild soap, soft toothbrush. Avoid ultrasonic cleaners for emeralds, pearls, or any piece with closed-back settings. Bring it back to us for a free annual ultrasonic clean.</p>',
    order: 5,
    enabled: true
  },
  {
    id: 'f6',
    category: 'shipping',
    question: 'Do you ship internationally?',
    answerHtml:
      '<p>Not at launch. India only for now. International shipping coming late 2026.</p>',
    order: 6,
    enabled: true
  },
  {
    id: 'f7',
    category: 'returns',
    question: 'What if the piece doesn\'t fit?',
    answerHtml:
      '<p>Rings can be resized free once within 6 months. Bracelets and bangles can be returned within 15 days for refund or exchange. <a href="/returns">Full return policy →</a></p>',
    order: 7,
    enabled: true
  }
];

export async function getFaq(): Promise<CmsFaqEntry[]> {
  const cms = await readCms();
  const all = nonEmpty(cms.faq) ?? DEFAULT_FAQ;
  return all.filter((f) => f.enabled !== false).sort((a, b) => a.order - b.order);
}
