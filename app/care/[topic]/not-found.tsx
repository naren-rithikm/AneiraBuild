import Link from 'next/link';

export const metadata = {
  title: 'Care topic not found — Aneira'
};

export default function CareTopicNotFound() {
  return (
    <div className="container brand-bleed">
      <div className="brand-bleed-inner">
        <span className="brand-bleed-eyebrow">Care · 404</span>
        <h1 className="brand-bleed-title">
          This topic has <em>quietly moved</em>.
        </h1>
        <p className="brand-bleed-copy">
          The care note you're looking for has been retired or the link is
          outdated. Our current care guide covers gold, silver, lab-grown
          diamonds, pearls, and reading a BIS hallmark.
        </p>
        <div className="brand-bleed-actions">
          <Link className="btn btn--primary" href="/care">
            Browse the Care Guide{' '}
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
