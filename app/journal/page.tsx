import { Suspense } from 'react';
import { getJournalArticles } from '@/lib/cms/public';
import { safeJsonLd } from '@/lib/cms/sanitize';
import JournalIndex from './JournalIndex';

export const revalidate = 300;

export async function generateMetadata() {
  return {
    title: 'Journal — Aneira',
    description:
      'Long-form stories on craft, heritage, and the slow life of fine jewellery.',
    alternates: { canonical: '/journal' }
  };
}

export default async function JournalIndexPage() {
  const articles = (await getJournalArticles()).filter(
    (a) => a.enabled !== false
  );

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'Journal', item: '/journal' }
    ]
  };

  return (
    <article className="container container--narrow editorial-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(ld) }}
      />
      <header className="editorial-head reveal">
        <span className="label">The Journal</span>
        <h1 className="h-display">
          <em>Slow stories</em>, finely told.
        </h1>
        <p className="editorial-lede">
          Heritage, craft, and the quiet life of fine jewellery. Updated weekly.
        </p>
      </header>

      <Suspense fallback={null}>
        <JournalIndex articles={articles} />
      </Suspense>
    </article>
  );
}
