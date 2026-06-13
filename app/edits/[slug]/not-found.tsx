import Link from 'next/link';

export const metadata = {
  title: 'Edition not found — Aneira'
};

export default function EditNotFound() {
  return (
    <div className="container brand-bleed">
      <div className="brand-bleed-inner">
        <span className="brand-bleed-eyebrow">Edits · 404</span>
        <h1 className="brand-bleed-title">
          This edition has <em>quietly retired</em>.
        </h1>
        <p className="brand-bleed-copy">
          The campaign you're looking for has wrapped, or the link is outdated.
          Wander our current collections — there is always a new edit in
          process.
        </p>
        <div className="brand-bleed-actions">
          <Link className="btn btn--primary" href="/shop">
            Browse Collections{' '}
            <span className="arrow" aria-hidden="true">
              →
            </span>
          </Link>
          <Link className="btn btn--secondary" href="/">
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}
