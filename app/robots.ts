import type { MetadataRoute } from 'next';

const BASE_URL = 'https://aneira-build.vercel.app';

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
