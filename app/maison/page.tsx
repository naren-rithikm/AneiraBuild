import { getMaison } from '@/lib/cms/public';
import { safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    title: 'La Maison — Aneira',
    description:
      'Forty years of craft. A Chennai atelier, the artisans who built it, and the principle that has not changed since 1986.',
    alternates: { canonical: '/maison' }
  };
}

export default async function MaisonPage() {
  const m = await getMaison();

  const organizationLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Aneira by Lalitha Thanga Maaligai',
    foundingDate: '1986',
    founder: { '@type': 'Person', name: m.founderName },
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'No. 11, Adambakkam Main Road',
      addressLocality: 'Chennai',
      postalCode: '600 088',
      addressRegion: 'Tamil Nadu',
      addressCountry: 'IN'
    }
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'La Maison', item: '/maison' }
    ]
  };

  return (
    <article className="container container--narrow editorial-page maison-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(organizationLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <header className="editorial-head reveal">
        <span className="label">La Maison</span>
        <h1 className="h-display">
          Forty years, <em>one principle</em>.
        </h1>
      </header>

      <p className="maison-intro reveal">{m.intro}</p>

      {m.founderQuote && (
        <blockquote className="maison-quote reveal">
          “{m.founderQuote}”
          <div className="maison-quote-byline">— {m.founderName}, founder</div>
        </blockquote>
      )}

      {m.timeline.length > 0 && (
        <section className="reveal" aria-labelledby="maison-timeline-heading">
          <h2 id="maison-timeline-heading" className="maison-craftsmen-title">
            A short history
          </h2>
          <ul className="maison-timeline">
            {m.timeline.map((t) => (
              <li key={`${t.year}-${t.title}`}>
                <span className="maison-timeline-year">{t.year}</span>
                <div>
                  <h3 className="maison-timeline-title">{t.title}</h3>
                  <p className="maison-timeline-body">{t.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {m.craftsmen.length > 0 && (
        <section className="reveal" aria-labelledby="maison-craftsmen-heading">
          <h2 id="maison-craftsmen-heading" className="maison-craftsmen-title">
            The artisans
          </h2>
          <ul className="maison-craftsmen-grid">
            {m.craftsmen.map((c) => (
              <li key={c.name}>
                {c.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={c.image}
                    alt={c.name}
                    className="maison-craftsman-img"
                    loading="lazy"
                    width={400}
                    height={533}
                  />
                ) : (
                  <div className="maison-craftsman-img" aria-hidden="true" />
                )}
                <h3 className="maison-craftsman-name">{c.name}</h3>
                <div className="maison-craftsman-role">{c.role}</div>
                {c.tenure && (
                  <div className="maison-craftsman-tenure">{c.tenure}</div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
