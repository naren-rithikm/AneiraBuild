import { getFaq } from '@/lib/cms/public';
import { cleanCmsHtml, safeJsonLd } from '@/lib/cms/sanitize';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'FAQ — Aneira',
  description: 'Answers to questions about pieces, sizing, shipping, returns, and care.',
  alternates: { canonical: '/faq' }
};

const CATEGORY_LABELS: Record<string, string> = {
  bridal: 'Bridal',
  'lab-grown': 'Lab-Grown Diamonds',
  sizing: 'Sizing',
  care: 'Care',
  shipping: 'Shipping',
  returns: 'Returns',
  custom: 'Custom orders'
};

export default async function FaqPage() {
  const entries = await getFaq();
  const grouped: Record<string, typeof entries> = {};
  for (const e of entries) {
    if (!grouped[e.category]) grouped[e.category] = [];
    grouped[e.category]!.push(e);
  }

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map((e) => ({
      '@type': 'Question',
      name: e.question,
      acceptedAnswer: { '@type': 'Answer', text: e.answerHtml.replace(/<[^>]+>/g, '') }
    }))
  };

  return (
    <article className="container container--narrow editorial-page faq-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(ld) }}
      />
      <header className="editorial-head reveal">
        <span className="label">Frequently asked</span>
        <h1 className="h-display">FAQ</h1>
        <p className="editorial-lede">
          Quick answers. For anything not covered here, write to{' '}
          <a href="mailto:hello@aneira.co">hello@aneira.co</a>.
        </p>
      </header>

      {Object.entries(grouped).map(([cat, items]) => (
        <section key={cat} className="faq-section reveal">
          <h2 className="faq-category">{CATEGORY_LABELS[cat] ?? cat}</h2>
          <dl className="faq-list">
            {items.map((e) => (
              <div key={e.id} className="faq-row">
                <dt>{e.question}</dt>
                <dd dangerouslySetInnerHTML={{ __html: cleanCmsHtml(e.answerHtml) }} />
              </div>
            ))}
          </dl>
        </section>
      ))}
    </article>
  );
}
