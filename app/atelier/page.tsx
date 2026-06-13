import Link from 'next/link';
import { getAtelier } from '@/lib/cms/public';
import { safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    title: 'The Atelier — Aneira',
    description:
      'Visit our Chennai flagship by appointment. Private viewings, video calls, and at-home consultations across the city.',
    alternates: { canonical: '/atelier' }
  };
}

function dayToSpec(day: string): string[] {
  // Map editor-typed labels to schema.org day tokens.
  const map: Record<string, string[]> = {
    Mon: ['Monday'],
    Tue: ['Tuesday'],
    Wed: ['Wednesday'],
    Thu: ['Thursday'],
    Fri: ['Friday'],
    Sat: ['Saturday'],
    Sun: ['Sunday'],
    Monday: ['Monday'],
    Tuesday: ['Tuesday'],
    Wednesday: ['Wednesday'],
    Thursday: ['Thursday'],
    Friday: ['Friday'],
    Saturday: ['Saturday'],
    Sunday: ['Sunday']
  };
  const parts = day.split(/[–\-]/).map((s) => s.trim());
  if (parts.length === 2 && map[parts[0]] && map[parts[1]]) {
    const order = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday'
    ];
    const a = order.indexOf(map[parts[0]][0]);
    const b = order.indexOf(map[parts[1]][0]);
    if (a >= 0 && b >= a) return order.slice(a, b + 1);
  }
  return map[day] ?? [];
}

export default async function AtelierPage() {
  const a = await getAtelier();

  const openingHoursSpecification = a.hours
    .map((h) => {
      const days = dayToSpec(h.day);
      const m = /(\d{1,2}[:.]\d{2})\s*[–\-]\s*(\d{1,2}[:.]\d{2})/.exec(h.hours);
      if (!days.length || !m) return null;
      return {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: days,
        opens: m[1].replace('.', ':'),
        closes: m[2].replace('.', ':')
      };
    })
    .filter(Boolean);

  const localBusinessLd = {
    '@context': 'https://schema.org',
    '@type': 'JewelryStore',
    name: 'Aneira by Lalitha Thanga Maaligai',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'No. 11, Adambakkam Main Road',
      addressLocality: 'Chennai',
      postalCode: '600 088',
      addressRegion: 'Tamil Nadu',
      addressCountry: 'IN'
    },
    telephone: a.phone,
    email: a.email,
    openingHoursSpecification
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
      { '@type': 'ListItem', position: 2, name: 'Atelier', item: '/atelier' }
    ]
  };

  const telHref = a.phone.replace(/\s+/g, '');
  const waDigits = a.whatsapp.replace(/[^\d]/g, '');

  return (
    <article className="container container--narrow editorial-page atelier-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(localBusinessLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <header className="editorial-head reveal">
        <span className="label">The Atelier</span>
        <h1 className="h-display">
          Visit us in <em>Chennai</em>.
        </h1>
        <p className="editorial-lede">{a.bookingNote}</p>
      </header>

      <div className="atelier-grid">
        <section className="reveal" aria-labelledby="atelier-visit-heading">
          <h2 id="atelier-visit-heading" className="maison-craftsmen-title">
            The flagship
          </h2>
          <p className="atelier-address">{a.flagshipAddress}</p>

          <h3 className="maison-craftsman-name" style={{ marginTop: 32 }}>
            Hours
          </h3>
          <ul className="atelier-hours">
            {a.hours.map((h) => (
              <li key={h.day}>
                <span className="day">{h.day}</span>
                <span>{h.hours}</span>
              </li>
            ))}
          </ul>

          <h3 className="maison-craftsman-name" style={{ marginTop: 32 }}>
            Contact
          </h3>
          <div className="atelier-contact">
            <div>
              Phone: <a href={`tel:${telHref}`}>{a.phone}</a>
            </div>
            <div>
              WhatsApp:{' '}
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noreferrer"
              >
                {a.whatsapp}
              </a>
            </div>
            <div>
              Email: <a href={`mailto:${a.email}`}>{a.email}</a>
            </div>
          </div>

          <div className="atelier-travel">
            <h3 className="maison-craftsman-name">Ways to meet</h3>
            <ul>
              {a.travelOptions.inStore && <li>In-atelier viewing, Chennai</li>}
              {a.travelOptions.videoCall && <li>Private video consultation</li>}
              {a.travelOptions.homeVisit && (
                <li>
                  At-home viewing
                  {a.travelOptions.homeVisitNote
                    ? ` — ${a.travelOptions.homeVisitNote}`
                    : ''}
                </li>
              )}
            </ul>
          </div>

          <div className="atelier-booking-cta">
            <Link className="btn btn--primary" href="/atelier/book">
              Book a private viewing{' '}
              <span className="arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </section>

        <aside className="reveal" aria-label="Location map">
          {a.flagshipMapEmbed ? (
            <iframe
              src={a.flagshipMapEmbed}
              className="atelier-map"
              title="Atelier location"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          ) : (
            <div
              className="atelier-map"
              role="img"
              aria-label="Map embed not configured"
            />
          )}
        </aside>
      </div>
    </article>
  );
}
