'use client';

/**
 * Deferred client-component shell.
 *
 * Server-component layouts (`async function RootLayout`) cannot pass
 * `ssr: false` to `next/dynamic` — Next.js throws at build. So we group
 * the not-immediately-critical client widgets here and let this client
 * boundary defer them.
 *
 * What lives here (and why):
 *   - DiscountModal  — fires after a delay; never blocks first paint.
 *   - HashScroll     — only matters once the user navigates to an anchor.
 *   - BackToTop      — needs scroll position past the fold; useless above.
 *
 * What stays eager in the layout (and why):
 *   - ScrollProgress  — paints the top bar; users notice on first scroll.
 *   - RevealObserver  — needs to attach an IO before sections enter view.
 *   - PageFade        — wraps children; lazy would defeat the fade.
 *   - Drawers / Toast — wired into the global store; eager keeps cart
 *                       open-from-anywhere predictable.
 */

import dynamic from 'next/dynamic';

const DiscountModal = dynamic(() => import('./DiscountModal'), { ssr: false });
const HashScroll = dynamic(() => import('./HashScroll'), { ssr: false });
const BackToTop = dynamic(() => import('./BackToTop'), { ssr: false });

export default function DeferredClientShell() {
  return (
    <>
      <DiscountModal />
      <HashScroll />
      <BackToTop />
    </>
  );
}
