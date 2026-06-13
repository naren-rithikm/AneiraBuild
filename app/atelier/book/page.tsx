import BookingForm from '@/components/atelier/BookingForm';
import Link from 'next/link';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Book a Visit — Aneira',
  description: 'Reserve a private viewing at the Aneira atelier in Chennai.',
  alternates: { canonical: '/atelier/book' }
};

export default function BookingPage() {
  return (
    <article className="container container--narrow editorial-page booking-page">
      <header className="editorial-head reveal">
        <Link href="/atelier" className="article-back">
          ← Atelier
        </Link>
        <span className="label">Book a viewing</span>
        <h1 className="h-display">
          Visit the <em>atelier</em>.
        </h1>
        <p className="editorial-lede">
          In-store, video, or home (within 25 km of Chennai). Tell us what you'd like
          to see, and we'll have it ready.
        </p>
      </header>
      <div className="reveal">
        <BookingForm />
      </div>
    </article>
  );
}
