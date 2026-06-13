import Link from 'next/link';
import { getCare } from '@/lib/cms/public';
import { safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    title: 'Care — Aneira',
    description:
      'How to look after gold, silver, lab-grown diamonds, pearls, and your BIS hallmark — written by the atelier.',
    alternates: { canonical: '/care' }
  };
}

export default async function CareIndexPage() {
  const topics = await getCare();

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'Care', item: '/care' }
    ]
  };

  return (
    <article className="container container--narrow editorial-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <header className="editorial-head reveal">
        <span className="label">Care Guide</span>
        <h1 className="h-display">
          Wear it. <em>Don't worry about it.</em>
        </h1>
        <p className="editorial-lede">
          A short, atelier-tested guide to keeping fine jewellery looking the
          way it did the day you brought it home.
        </p>
      </header>

      <ul className="care-grid">
        {topics.map((t) => (
          <li key={t.id} className="reveal">
            <Link href={`/care/${t.slug}`} className="care-card">
              <h2>{t.title}</h2>
              <p>{t.excerpt}</p>
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
