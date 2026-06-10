import Link from 'next/link';

export const metadata = {
  title: 'Not found — Aneira'
};

export default function NotFound() {
  return (
    <div className="brand-bleed">
      <div className="brand-bleed-inner">
        <span className="brand-bleed-eyebrow">404 · Not found</span>
        <h1 className="brand-bleed-title">
          The piece you're looking for has <em>quietly moved</em>.
        </h1>
        <p className="brand-bleed-copy">
          The link may be outdated, or the piece has retired from the
          collection. Wander our current collections — the atelier always has
          something new in process.
        </p>
        <div className="brand-bleed-actions">
          <Link className="btn btn--primary" href="/shop">
            Browse Collections <span className="arrow" aria-hidden="true">→</span>
          </Link>
          <Link className="btn btn--secondary" href="/">
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}
