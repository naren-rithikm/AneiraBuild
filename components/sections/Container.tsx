import type { CSSProperties, ReactNode } from 'react';

type Width = 'wide' | 'narrow';
type Padding = 'none' | 'tight' | 'normal' | 'tall';

const widthClass: Record<Width, string> = {
  wide: 'container',
  narrow: 'container container--narrow'
};

const padClass: Record<Padding, string> = {
  none: '',
  tight: 'pad-tight',
  normal: 'pad-normal',
  tall: 'pad-tall'
};

/**
 * Brand-tokened container. Replaces the inline `style={{...}}` + raw
 * `<div className="container">` pattern that's spreading across pages.
 *
 * `width="wide"`   uses `--container` (1280px max).
 * `width="narrow"` uses `--container-narrow` (880px max). For editorial
 *                  text columns where a 1280px line length would be
 *                  unreadable.
 */
export function Container({
  width = 'wide',
  pad = 'normal',
  as: As = 'div',
  className = '',
  style,
  children
}: {
  width?: Width;
  pad?: Padding;
  as?: 'div' | 'section' | 'article' | 'header' | 'footer' | 'aside';
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const cls = [widthClass[width], padClass[pad], className].filter(Boolean).join(' ');
  return (
    <As className={cls} style={style}>
      {children}
    </As>
  );
}
