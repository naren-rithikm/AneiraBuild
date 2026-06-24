/**
 * Trust-badges strip — BIS hallmark / fast shipping / free insured shipping /
 * returns. Self-contained (no CMS dependency) so it can drop into the PDP
 * and anywhere else. Pure presentational; safe in a Server Component.
 */

type Badge = { icon: React.ReactNode; title: string; body: string };

const STROKE = {
  fill: 'none',
  stroke: 'url(#tb-gold)',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const BADGES: Badge[] = [
  {
    title: 'BIS Hallmark Jewellery',
    body: 'Authenticity Guaranteed, Purity Assured',
    icon: (
      <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16 6 5 25h22L16 6Z" {...STROKE} />
        <circle cx="16" cy="20" r="3" {...STROKE} />
      </svg>
    ),
  },
  {
    title: 'Fast Shipping',
    body: 'Swift & Secure Delivery to Your Doorstep',
    icon: (
      <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M3 9h14v11H3zM17 13h6l4 4v3h-10z" {...STROKE} />
        <circle cx="9" cy="23" r="2.4" {...STROKE} />
        <circle cx="22" cy="23" r="2.4" {...STROKE} />
      </svg>
    ),
  },
  {
    title: 'Assured Quality',
    body: 'Hand-finished & quality-checked, every single piece',
    icon: (
      <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="13" r="9" {...STROKE} />
        <path d="m12 13 3 3 5-6" {...STROKE} />
        <path d="M10 21l-2 7 8-3 8 3-2-7" {...STROKE} />
      </svg>
    ),
  },
  {
    title: 'Return Policy',
    body: '15 Days Easy Returns Guaranteed',
    icon: (
      <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M26 16a10 10 0 1 1-3-7.1M23 4v5h-5" {...STROKE} />
        <text x="16" y="20" textAnchor="middle" fontSize="9" fontWeight="700" fill="url(#tb-gold)">
          15
        </text>
      </svg>
    ),
  },
];

export default function TrustBadges({ className = '' }: { className?: string }) {
  return (
    <div className={'trust-badges-wrap ' + className}>
      {/* Gradient def lives OUTSIDE the grid so it never occupies a cell. */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        focusable="false"
        style={{ position: 'absolute' }}
      >
        <defs>
          <linearGradient id="tb-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#E7C980" />
            <stop offset="1" stopColor="#B8893B" />
          </linearGradient>
        </defs>
      </svg>
      <div className="trust-badges" aria-label="Our promises">
        {BADGES.map((b) => (
          <div className="trust-badge" key={b.title}>
            <div className="trust-badge-icon">{b.icon}</div>
            <div className="trust-badge-title">{b.title}</div>
            <p className="trust-badge-body">{b.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
