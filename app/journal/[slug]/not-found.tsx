import Link from 'next/link';

export const metadata = {
  title: 'Story not found — Aneira Journal'
};

export default function ArticleNotFound() {
  return (
    <div className="container brand-bleed">
      <div className="brand-bleed-inner">
        <span className="brand-bleed-eyebrow">Journal · 404</span>
        <h1 className="brand-bleed-title">
          This story has <em>moved on</em>.
        </h1>
        <p className="brand-bleed-copy">
          The article you're looking for has been archived or retired. Wander
          our current edition — there is always something new in the slow
          stack.
        </p>
        <div className="brand-bleed-actions">
          <Link className="btn btn--primary" href="/journal">
            Browse the Journal{' '}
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
