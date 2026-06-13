import { getPress } from '@/lib/cms/public';
import { safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    title: 'Press — Aneira',
    description:
      'Aneira in the press. Features, mentions, and the outlets that have covered the atelier.',
    alternates: { canonical: '/press' }
  };
}

export default async function PressPage() {
  const press = await getPress();

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'Press', item: '/press' }
    ]
  };

  return (
    <article className="container container--narrow editorial-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <header className="editorial-head reveal">
        <span className="label">In the Press</span>
        <h1 className="h-display">
          Where we've been <em>written about</em>.
        </h1>
        <p className="editorial-lede">
          Selected features and mentions. For press enquiries, write to{' '}
          <a href="mailto:press@aneira.co">press@aneira.co</a>.
        </p>
      </header>

      {press.outlets.length > 0 && (
        <section className="reveal" aria-labelledby="press-outlets-heading">
          <h2 id="press-outlets-heading" className="maison-craftsmen-title">
            Featured in
          </h2>
          <ul className="press-outlets-grid">
            {press.outlets.map((o) => (
              <li key={o.name}>
                {o.href ? (
                  <a href={o.href} target="_blank" rel="noreferrer">
                    {o.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={o.logo}
                        alt={o.name}
                        loading="lazy"
                        width={120}
                        height={48}
                      />
                    ) : (
                      <span>{o.name}</span>
                    )}
                  </a>
                ) : o.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={o.logo}
                    alt={o.name}
                    loading="lazy"
                    width={120}
                    height={48}
                  />
                ) : (
                  <span>{o.name}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {press.features.length === 0 ? (
        <p className="editorial-empty">
          We're a quiet house. New features land here as they go to print.
        </p>
      ) : (
        <section className="reveal" aria-labelledby="press-features-heading">
          <h2 id="press-features-heading" className="maison-craftsmen-title">
            Recent features
          </h2>
          <ul className="press-features">
            {press.features.map((f) => (
              <li key={f.id}>
                <div className="press-feature-outlet">{f.outlet}</div>
                <h3 className="press-feature-title">
                  {f.href ? (
                    <a href={f.href} target="_blank" rel="noreferrer">
                      {f.title}
                    </a>
                  ) : (
                    f.title
                  )}
                </h3>
                {f.quote && (
                  <p className="press-feature-quote">“{f.quote}”</p>
                )}
                {f.date && (
                  <div className="press-feature-date">
                    {(() => {
                      const d = new Date(f.date);
                      return Number.isNaN(d.getTime())
                        ? f.date
                        : d.toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric'
                          });
                    })()}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
