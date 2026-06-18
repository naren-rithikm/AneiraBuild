import type { Metadata } from 'next';
import { Cormorant_Garamond, Inter } from 'next/font/google';
import './globals.css';
import './enhancements.css';
import './cinema.css';
import './sections.css';
import './banners.css';
import './editorial.css';
import { StoreProvider } from '@/components/StoreProvider';
import NavSlot from '@/components/NavSlot';
import Footer from '@/components/Footer';
import Drawers, { type CartUpsellPayload } from '@/components/Drawers';
import Toast from '@/components/Toast';
import RevealObserver from '@/components/Reveal';
import ScrollProgress from '@/components/ScrollProgress';
import PageFade from '@/components/PageFade';
import DeferredClientShell from '@/components/DeferredClientShell';
import MetalPriceBar from '@/components/MetalPriceBar';
import AnnouncementBarSlot from '@/components/banners/AnnouncementBarSlot';
import BannerSlot from '@/components/banners/BannerSlot';
import AdminLauncherSlot from '@/components/admin/AdminLauncherSlot';
import PostHogProvider from '@/components/PostHogProvider';
import CookieConsent from '@/components/CookieConsent';
import { getMetalPrices } from '@/lib/cms/public';
import { getBannerForSlot } from '@/lib/cms/banners';
import { cleanCmsHtml, safeJsonLd } from '@/lib/cms/sanitize';
import { env } from '@/lib/env';

// Site URL drives canonical, metadataBase, Organization URLs, sitemap.
// Defensive `??` fallback because test runs set `skipValidation=true` and
// then `env.NEXT_PUBLIC_SITE_URL` resolves to `undefined`. In production
// the value comes from the Vercel env var; in dev / preview without the
// var set, the vercel.app default works too.
const SITE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira-build.vercel.app').replace(
  /\/$/,
  ''
);

// Match the weights that previously shipped via the Google Fonts <link>:
//   Cormorant Garamond — 300/400/500/600 + italics 300/400
//   Inter — 300/400/500/600
// globals.css uses font-weight:300 on .h-display and headings; missing
// weights silently snap to the nearest, producing a subtle visual drift
// on the locked Aneira identity. Keep the set in sync with the old link.
const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-cormorant',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Aneira by Lalitha Thanga Maaligai. A quiet language of luxury.',
    template: '%s — Aneira'
  },
  description:
    'A Chennai atelier of fine jewellery. Crafted by master artisans since 1986, designed for the way modern women live.',
  applicationName: 'Aneira',
  authors: [{ name: 'Lalitha Thanga Maaligai' }],
  generator: 'Next.js',
  keywords: [
    'jewellery',
    'gold',
    'diamond',
    'silver',
    'Chennai',
    'bridal',
    'lab-grown diamonds',
    'BIS hallmark'
  ],
  openGraph: {
    title: 'Aneira by Lalitha Thanga Maaligai',
    description: 'A Chennai atelier of fine jewellery since 1986.',
    siteName: 'Aneira',
    type: 'website',
    locale: 'en_IN',
    url: SITE_URL,
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Aneira — A quiet language of luxury.'
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Aneira by Lalitha Thanga Maaligai',
    description: 'A Chennai atelier of fine jewellery since 1986.',
    images: ['/opengraph-image']
  },
  alternates: {
    canonical: '/'
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1
    }
  }
};

// Organization JSON-LD is built once from the lib/seo module so the
// site URL + NAP toggle stay in a single source. contactPoint is
// emitted ONLY when both NEXT_PUBLIC_CONTACT_PHONE and
// NEXT_PUBLIC_CONTACT_EMAIL are set; stub phone/email in LocalBusiness
// markup hurts Google's NAP consistency check.
import { buildOrganizationLd } from '@/lib/seo/jsonld';
const ORGANIZATION_LD = buildOrganizationLd({
  siteUrl: SITE_URL,
  contact: {
    phone: env.NEXT_PUBLIC_CONTACT_PHONE,
    email: env.NEXT_PUBLIC_CONTACT_EMAIL,
  },
});

export default async function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const metalPrices = await getMetalPrices();
  const cartUpsellBanner = await getBannerForSlot('cart-upsell');
  const cartUpsell: CartUpsellPayload | null = cartUpsellBanner
    ? {
        id: cartUpsellBanner.id,
        eyebrow: cartUpsellBanner.eyebrow,
        body: cartUpsellBanner.body,
        ctaText: cartUpsellBanner.ctaText,
        ctaHref: cartUpsellBanner.ctaHref,
        surface: cartUpsellBanner.surface,
        textColor: cartUpsellBanner.textColor,
        titleHtmlSafe: cleanCmsHtml(cartUpsellBanner.titleHtml)
      }
    : null;
  return (
    <html lang="en" className={`${cormorant.variable} ${inter.variable}`}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
        {/* Shopify CDN hosts catalog images + checkout assets; preconnect saves
            ~100-200ms on the first image fetch. dns-prefetch covers the
            Storefront API host for non-image traffic (collections, cart). */}
        <link rel="preconnect" href="https://cdn.shopify.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://aneira-2.myshopify.com" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(ORGANIZATION_LD) }}
        />
      </head>
      <body>
        <a href="#main-content" className="skip-link">Skip to main content</a>
        <StoreProvider>
          <ScrollProgress />
          <AnnouncementBarSlot />
          <MetalPriceBar prices={metalPrices} />
          <NavSlot />
          <main id="main-content">
            <PageFade>{children}</PageFade>
          </main>
          <BannerSlot slot="footer-pre" />
          <Footer />
          <Drawers cartUpsell={cartUpsell} />
          <Toast />
          <RevealObserver />
          {/* DiscountModal / HashScroll / BackToTop are client-only and
              non-critical — defer them out of the shared chunk via the
              client shell so they don't bloat every route's First Load JS. */}
          <DeferredClientShell />
          <AdminLauncherSlot />
          <PostHogProvider />
          <CookieConsent />
          {env.NEXT_PUBLIC_WHATSAPP_E164 && (
            <a
              href={`https://wa.me/${env.NEXT_PUBLIC_WHATSAPP_E164}?text=Hello%20Aneira%2C%20I%27m%20interested%20in`}
              className="whatsapp-float"
              aria-label="Chat on WhatsApp"
              target="_blank"
              rel="noreferrer"
            >
              <svg width="26" height="26" viewBox="0 0 26 26" fill="currentColor" aria-hidden="true">
                <path d="M13 2C6.9 2 2 6.9 2 13c0 2.1.6 4.2 1.8 6L2 24l5.3-1.7c1.7 1 3.7 1.5 5.7 1.5 6.1 0 11-4.9 11-11S19.1 2 13 2Zm0 20c-1.8 0-3.5-.5-4.9-1.4l-.4-.2-3.1 1 1-3.1-.2-.4C4.6 16.5 4 14.8 4 13c0-5 4-9 9-9s9 4 9 9-4 9-9 9Zm5-6.8c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.2-.7.1s-.7.9-.9 1.1c-.2.2-.3.2-.6.1-.3-.2-1.2-.4-2.3-1.4-.8-.7-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6.1-.1.3-.3.4-.5.1-.1.2-.3.3-.5.1-.2 0-.4 0-.5 0-.1-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s1 2.6 1.1 2.8c.1.2 2 3 4.8 4.1.7.3 1.2.5 1.5.6.7.2 1.3.2 1.8.1.5-.1 1.7-.7 1.9-1.3.2-.7.2-1.2.2-1.3-.1-.1-.3-.2-.6-.3Z" />
              </svg>
            </a>
          )}
        </StoreProvider>
      </body>
    </html>
  );
}
