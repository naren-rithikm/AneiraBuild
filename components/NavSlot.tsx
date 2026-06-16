'use client';

/**
 * Client-fetches the customer session via /api/me on mount.
 *
 * Why client-fetch instead of server-read:
 *   In Next.js 14, ANY cookies() call in the layout tree marks every
 *   downstream page dynamic — bypassing Vercel Edge Cache entirely.
 *   Reading the session here as a client effect lets all public pages
 *   (journal, edits, atelier, etc.) be edge-cached with revalidate.
 *
 *   Trade-off: brief flash of "Sign in" CTA on first render before
 *   /api/me resolves. The CTA simply swaps to UserMenu when the
 *   customer is signed in. Standard pattern used by Vercel, Stripe,
 *   Linear, etc. on their public marketing routes.
 *
 *   The cost is ~50ms of client JS round-trip on first paint.
 *   The gain is ~600ms-2s TTFB improvement on every public page.
 */

import { useEffect, useState } from 'react';
import Nav, { type NavCollection } from './Nav';

type Me = { signedIn: boolean; firstName?: string | null; email?: string | null };

export default function NavSlot({
  collections = []
}: {
  collections?: NavCollection[];
}) {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { signedIn: false }))
      .then((data) => {
        if (!cancelled) setMe(data);
      })
      .catch(() => {
        if (!cancelled) setMe({ signedIn: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Nav
      signedIn={Boolean(me?.signedIn)}
      firstName={me?.firstName ?? null}
      email={me?.email ?? null}
      collections={collections}
    />
  );
}
