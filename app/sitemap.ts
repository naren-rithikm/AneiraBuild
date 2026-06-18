import type { MetadataRoute } from 'next';
import { loadAllProducts } from '@/lib/catalog-adapter';
import { getStaticCatalogCtx } from '@/lib/request-context';
import { getJournalArticles, getEdits, getCare } from '@/lib/cms/public';
import { env } from '@/lib/env';

// Strip trailing slash defensively in case env was set with one. Driven
// by NEXT_PUBLIC_SITE_URL so the cutover from vercel.app → real domain
// updates every sitemap entry in one config change — otherwise Google
// keeps indexing the staging URLs and de-indexes prod.
const BASE_URL = (env.NEXT_PUBLIC_SITE_URL ?? 'https://aneira-build.vercel.app').replace(
  /\/$/,
  ''
);

export const revalidate = 3600; // 1 hour

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  // Static routes
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${BASE_URL}/`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${BASE_URL}/shop`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${BASE_URL}/shop/everyday-gold`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${BASE_URL}/shop/bridal-gold`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${BASE_URL}/shop/lab-diamond`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${BASE_URL}/shop/silver`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${BASE_URL}/journal`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${BASE_URL}/maison`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE_URL}/atelier`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE_URL}/atelier/book`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE_URL}/care`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE_URL}/press`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE_URL}/faq`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE_URL}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE_URL}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE_URL}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE_URL}/returns`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE_URL}/shipping`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE_URL}/refund`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE_URL}/cookies`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
  ];

  // Dynamic routes — products + journal articles + edits + care topics.
  // Each section wrapped so a Shopify / Supabase outage cannot tank the sitemap.
  const dynamicRoutes: MetadataRoute.Sitemap = [];

  try {
    const products = await loadAllProducts(getStaticCatalogCtx());
    dynamicRoutes.push(
      ...products.map((p) => ({
        url: `${BASE_URL}/product/${p.id}`,
        lastModified: now,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })),
    );
  } catch {
    /* swallow — sitemap must always render */
  }

  try {
    const articles = await getJournalArticles();
    dynamicRoutes.push(
      ...articles
        .filter((a) => a.enabled !== false)
        .map((a) => ({
          url: `${BASE_URL}/journal/${a.slug}`,
          lastModified: a.publishedAt ? new Date(a.publishedAt) : now,
          changeFrequency: 'monthly' as const,
          priority: 0.6,
        })),
    );
  } catch {
    /* swallow */
  }

  try {
    const edits = await getEdits();
    dynamicRoutes.push(
      ...edits
        .filter((e) => e.enabled !== false)
        .map((e) => ({
          url: `${BASE_URL}/edits/${e.slug}`,
          lastModified: now,
          changeFrequency: 'weekly' as const,
          priority: 0.6,
        })),
    );
  } catch {
    /* swallow */
  }

  try {
    const care = await getCare();
    dynamicRoutes.push(
      ...care.map((c) => ({
        url: `${BASE_URL}/care/${c.slug}`,
        lastModified: now,
        changeFrequency: 'monthly' as const,
        priority: 0.5,
      })),
    );
  } catch {
    /* swallow */
  }

  return [...staticRoutes, ...dynamicRoutes];
}
