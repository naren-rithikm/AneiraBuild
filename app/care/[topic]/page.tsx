import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCareTopic } from '@/lib/cms/public';
import { cleanCmsHtml, safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

type Params = { topic: string };

export async function generateMetadata({ params }: { params: Params }) {
  const t = await getCareTopic(params.topic);
  if (!t) return { title: 'Care — Aneira' };
  return {
    title: `${t.title} — Aneira Care`,
    description: t.excerpt,
    alternates: { canonical: `/care/${t.slug}` }
  };
}

export default async function CareTopicPage({ params }: { params: Params }) {
  const t = await getCareTopic(params.topic);
  if (!t) notFound();

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'Care', item: '/care' },
      {
        '@type': 'ListItem',
        position: 3,
        name: t.title,
        item: `/care/${t.slug}`
      }
    ]
  };

  return (
    <article className="container container--narrow editorial-page care-topic-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <header className="article-head reveal">
        <Link href="/care" className="article-back">
          ← Care
        </Link>
        <h1 className="h-display article-title" style={{ marginTop: 24 }}>
          {t.title}
        </h1>
        <p className="editorial-lede">{t.excerpt}</p>
      </header>

      {t.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={t.image}
          alt=""
          className="article-hero reveal"
          loading="lazy"
          width={1600}
          height={900}
        />
      )}

      <div
        className="article-body editorial-prose reveal"
        dangerouslySetInnerHTML={{ __html: cleanCmsHtml(t.bodyHtml) }}
      />
    </article>
  );
}
