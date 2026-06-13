import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getEdit } from '@/lib/cms/public';
import { cleanCmsHtml, safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

type Params = { slug: string };

export async function generateMetadata({ params }: { params: Params }) {
  const e = await getEdit(params.slug);
  if (!e) return { title: 'Edition — Aneira' };
  return {
    title: `${e.title} — Aneira`,
    description: e.eyebrow,
    alternates: { canonical: `/edits/${e.slug}` },
    openGraph: {
      title: e.title,
      description: e.eyebrow,
      images: e.heroImage ? [{ url: e.heroImage }] : undefined,
      type: 'article'
    }
  };
}

export default async function EditPage({ params }: { params: Params }) {
  const e = await getEdit(params.slug);
  if (!e) notFound();

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'Edits', item: '/shop' },
      {
        '@type': 'ListItem',
        position: 3,
        name: e.title,
        item: `/edits/${e.slug}`
      }
    ]
  };

  return (
    <article className="container container--narrow editorial-page edit-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <header className="editorial-head reveal">
        <span className="label">{e.eyebrow}</span>
        <h1 className="h-display article-title">{e.title}</h1>
      </header>

      {e.heroImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={e.heroImage}
          alt=""
          className="article-hero reveal"
          loading="eager"
          width={1600}
          height={900}
        />
      )}

      <div
        className="article-body editorial-prose reveal"
        dangerouslySetInnerHTML={{ __html: cleanCmsHtml(e.body) }}
      />

      {e.pieces.length > 0 && (
        <section
          className="edit-pieces reveal"
          aria-labelledby="edit-pieces-heading"
        >
          <h2 id="edit-pieces-heading" className="maison-craftsmen-title">
            Pieces in this edition
          </h2>
          <ul className="edit-pieces-list">
            {e.pieces.map((handle) => (
              <li key={handle}>
                <Link href={`/product/${handle}`} prefetch={false}>
                  {handle.replace(/-/g, ' ')}
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
