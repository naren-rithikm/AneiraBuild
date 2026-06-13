import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPolicy } from '@/lib/cms/public';
import { cleanCmsHtml, safeJsonLd } from '@/lib/cms/sanitize';
import type { CmsPolicySlug } from '@/lib/cms/types';

const ALL_SLUGS: { slug: CmsPolicySlug; href: string; label: string }[] = [
  { slug: 'privacy', href: '/privacy', label: 'Privacy' },
  { slug: 'terms', href: '/terms', label: 'Terms' },
  { slug: 'returns', href: '/returns', label: 'Returns' },
  { slug: 'shipping', href: '/shipping', label: 'Shipping' },
  { slug: 'refund', href: '/refund', label: 'Refund' },
  { slug: 'cookies', href: '/cookies', label: 'Cookies' }
];

export default async function LegalPage({ slug }: { slug: CmsPolicySlug }) {
  const policy = await getPolicy(slug);
  if (!policy) notFound();

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: policy.title,
    dateModified: policy.lastUpdated
  };

  return (
    <article className="container container--narrow editorial-page legal-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(ld) }}
      />
      <header className="editorial-head reveal">
        <span className="label">Policy</span>
        <h1 className="h-display">{policy.title}</h1>
        <p className="editorial-lede">Last updated {policy.lastUpdated}.</p>
      </header>
      <nav className="legal-nav reveal" aria-label="All policies">
        {ALL_SLUGS.map((p) => (
          <Link
            key={p.slug}
            href={p.href}
            className={p.slug === slug ? 'active' : ''}
            prefetch={false}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <div
        className="editorial-prose reveal"
        dangerouslySetInnerHTML={{ __html: cleanCmsHtml(policy.bodyHtml) }}
      />
    </article>
  );
}
