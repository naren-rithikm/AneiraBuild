import type { CSSProperties, ReactNode } from 'react';

type Surface = 'cream' | 'ivory' | 'navy' | 'navy-deep';

const surfaceClass: Record<Surface, string> = {
  cream: 'surface-cream',
  ivory: 'surface-ivory',
  navy: 'surface-navy',
  'navy-deep': 'surface-navy-deep'
};

/**
 * Brand `<section>` primitive with surface tinting. Use to alternate
 * cream → navy → cream rhythm across the page without re-declaring the
 * same padding + background on every site section.
 */
export function Section({
  surface = 'cream',
  id,
  className = '',
  style,
  children
}: {
  surface?: Surface;
  id?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={[surfaceClass[surface], className].filter(Boolean).join(' ')}
      style={style}
    >
      {children}
    </section>
  );
}
