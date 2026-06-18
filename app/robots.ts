import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

const BASE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira-build.vercel.app').replace(
  /\/$/,
  ''
);

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin/', '/api/', '/account/', '/atelier/book'],
      },
      // Block notorious aggressive scrapers.
      { userAgent: ['AhrefsBot', 'SemrushBot', 'MJ12bot'], disallow: '/' },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
