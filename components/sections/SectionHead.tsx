import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * The brand's recurring "section eyebrow + display title + view-all link"
 * pattern. Replaces the inline `style={{}}` overrides on app/page.tsx that
 * the Stage-2 audit flagged (FLAG-4, FLAG-5).
 *
 * `align="center"` swaps to the centered variant used on Trust + Instagram +
 * Atelier sections.
 */
export function SectionHead({
  eyebrow,
  title,
  link,
  align = 'left',
  className = ''
}: {
  eyebrow?: string;
  title: ReactNode;
  link?: { href: string; label: string };
  align?: 'left' | 'center';
  className?: string;
}) {
  const cls = [
    'section-head',
    'reveal',
    align === 'center' ? 'section-head--center' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls}>
      <div>
        {eyebrow && <span className="label">{eyebrow}</span>}
        <h2 className="h-display">{title}</h2>
      </div>
      {link && (
        <Link className="link" href={link.href}>
          {link.label} <span aria-hidden="true">→</span>
        </Link>
      )}
    </div>
  );
}
