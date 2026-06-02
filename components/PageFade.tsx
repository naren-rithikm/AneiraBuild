'use client';

import { usePathname } from 'next/navigation';

/** Maps a route to a distinct entrance animation variant. */
function variantFor(pathname: string): string {
  if (pathname === '/') return 'home';
  if (pathname.startsWith('/product')) return 'pdp';
  if (pathname.startsWith('/shop')) return 'shop';
  if (pathname.startsWith('/account')) return 'account';
  return 'default';
}

export default function PageFade({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const variant = variantFor(pathname);

  // `key={pathname}` remounts on navigation, so the CSS animation replays
  // fresh each time without manual reflow juggling.
  return (
    <div key={pathname} className={`page-anim page-anim--${variant}`}>
      {children}
    </div>
  );
}
