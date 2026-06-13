import ContactForm from '@/components/contact/ContactForm';
import { getAtelier } from '@/lib/cms/public';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Contact — Aneira',
  description: 'Reach the atelier by email, phone, WhatsApp, or this form.',
  alternates: { canonical: '/contact' }
};

export default async function ContactPage() {
  const atelier = await getAtelier();
  return (
    <article className="container container--narrow editorial-page contact-page">
      <header className="editorial-head reveal">
        <span className="label">Reach out</span>
        <h1 className="h-display">We'd love to hear from you.</h1>
      </header>
      <div className="contact-grid">
        <div className="contact-form-wrap reveal">
          <ContactForm />
        </div>
        <aside className="contact-info reveal">
          <h2>Atelier</h2>
          <p style={{ whiteSpace: 'pre-line' }}>{atelier.flagshipAddress}</p>
          {atelier.phone && (
            <p>
              Phone:{' '}
              <a href={`tel:${atelier.phone.replace(/\s/g, '')}`}>{atelier.phone}</a>
            </p>
          )}
          {atelier.whatsapp && (
            <p>
              WhatsApp:{' '}
              <a
                href={`https://wa.me/${atelier.whatsapp.replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
              >
                {atelier.whatsapp}
              </a>
            </p>
          )}
          {atelier.email && (
            <p>
              Email: <a href={`mailto:${atelier.email}`}>{atelier.email}</a>
            </p>
          )}
        </aside>
      </div>
    </article>
  );
}
