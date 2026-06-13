import Image from 'next/image';
import Link from 'next/link';
import { getJournalArticles } from '@/lib/cms/public';
import { safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    title: 'Journal — Aneira',
    description:
      'Long-form stories on craft, heritage, and the slow life of fine jewellery.',
    alternates: { canonical: '/journal' }
  };
}

export default async function JournalIndexPage({
  searchParams
}: {
  searchParams?: { tag?: string };
}) {
  const all = (await getJournalArticles()).filter((a) => a.enabled !== false);
  const selectedTag = searchParams?.tag?.toLowerCase();
  const articles = selectedTag
    ? all.filter((a) => a.tag.toLowerCase() === selectedTag)
    : all;
  const allTags = Array.from(new Set(all.map((a) => a.tag))).sort();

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

      {allTags.length > 1 && (
        <nav className="journal-tags reveal" aria-label="Filter by tag">
          <Link href="/journal" className={!selectedTag ? 'active' : ''}>
            All
          </Link>
          {allTags.map((t) => (
            <Link
              key={t}
              href={`/journal?tag=${encodeURIComponent(t.toLowerCase())}`}
              className={selectedTag === t.toLowerCase() ? 'active' : ''}
            >
              {t}
            </Link>
          ))}
        </nav>
      )}

      {articles.length === 0 ? (
        <p className="editorial-empty">
          No articles in this tag. <Link href="/journal">Browse all</Link>.
        </p>
      ) : (
        <ul className="journal-grid">
          {articles.map((a) => (
            <li key={a.id} className="journal-card reveal">
              <Link href={`/journal/${a.slug}`} prefetch={false}>
                {a.image && (
                  <Image
                    src={a.image}
                    alt={a.title}
                    className="journal-card-img"
                    width={800}
                    height={600}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  />
                )}
                <div className="journal-card-meta">
                  <span className="journal-card-tag">{a.tag}</span>
                  <span className="journal-card-read">{a.read}</span>
                </div>
                <h2 className="journal-card-title">{a.title}</h2>
                <p className="journal-card-excerpt">{a.excerpt}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
