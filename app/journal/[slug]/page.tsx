import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getJournalArticle, getJournalArticles } from '@/lib/cms/public';
import { cleanCmsHtml, safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

type Params = { slug: string };

export async function generateMetadata({ params }: { params: Params }) {
  const a = await getJournalArticle(params.slug);
  if (!a) return { title: 'Journal — Aneira' };
  return {
    title: `${a.title} — Aneira Journal`,
    description: a.excerpt,
    alternates: { canonical: `/journal/${a.slug}` },
    openGraph: {
      title: a.title,
      description: a.excerpt,
      images: a.image ? [{ url: a.image }] : undefined,
      type: 'article',
      publishedTime: a.publishedAt || undefined,
      authors: [a.author]
    }
  };
}

export default async function JournalArticlePage({
  params
}: {
  params: Params;
}) {
  const a = await getJournalArticle(params.slug);
  if (!a) notFound();

  const all = await getJournalArticles();
  const related = (a.relatedSlugs ?? [])
    .map((s) => all.find((x) => x.slug === s))
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .slice(0, 3);

  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    image: a.image ? [a.image] : undefined,
    datePublished: a.publishedAt,
    author: { '@type': 'Person', name: a.author },
    publisher: {
      '@type': 'Organization',
      name: 'Aneira by Lalitha Thanga Maaligai'
    },
    description: a.excerpt
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'Journal', item: '/journal' },
      {
        '@type': 'ListItem',
        position: 3,
        name: a.title,
        item: `/journal/${a.slug}`
      }
    ]
  };

  return (
    <article className="container container--narrow editorial-page article-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(articleLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <header className="article-head reveal">
        <Link href="/journal" className="article-back">
          ← Journal
        </Link>
        <div className="article-meta">
          <span className="article-tag">{a.tag}</span>
          <span className="article-read">{a.read}</span>
        </div>
        <h1 className="h-display article-title">{a.title}</h1>
        <div className="article-byline">
          By {a.author}
          {a.publishedAt
            ? ` · ${new Date(a.publishedAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'long',
                year: 'numeric'
              })}`
            : ''}
        </div>
      </header>

      {a.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={a.image}
          alt=""
          className="article-hero reveal"
          loading="eager"
          width={1600}
          height={900}
        />
      )}

      <div
        className="article-body editorial-prose reveal"
        dangerouslySetInnerHTML={{ __html: cleanCmsHtml(a.bodyHtml) }}
      />

      {a.pullquote && (
        <blockquote className="article-pullquote reveal">
          <span aria-hidden="true">“</span>
          {a.pullquote}
          <span aria-hidden="true">”</span>
        </blockquote>
      )}

      {related.length > 0 && (
        <section
          className="article-related reveal"
          aria-labelledby="related-heading"
        >
          <h2 id="related-heading">Also in the Journal</h2>
          <ul className="article-related-grid">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/journal/${r.slug}`}>
                  {r.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.image}
                      alt={r.title}
                      loading="lazy"
                      width={440}
                      height={330}
                    />
                  )}
                  <h3>{r.title}</h3>
                  <p>{r.excerpt}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
