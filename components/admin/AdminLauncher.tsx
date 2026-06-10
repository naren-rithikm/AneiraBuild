'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { devLoginAction } from '@/actions/admin';

/**
 * Floating "Admin" launcher pinned to the bottom-left of every page when the
 * site is running in dev mode. One click → `devLoginAction` mints the admin
 * cookie → router pushes to `/admin`. No password screen.
 *
 * In production the parent (`AdminLauncherSlot`) refuses to render this at
 * all, so it never reaches the live storefront unless an operator
 * deliberately undoes the gate.
 */
export default function AdminLauncher() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const launch = async () => {
    setBusy(true);
    try {
      const res = await devLoginAction();
      if (res.ok) {
        router.push('/admin');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className="admin-launcher"
      onClick={launch}
      disabled={busy}
      aria-label="Open admin"
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <circle cx="7" cy="5" r="2.5" stroke="currentColor" strokeWidth="1.3" />
        <path d="M2 12c0-2.5 2.2-4 5-4s5 1.5 5 4" stroke="currentColor" strokeWidth="1.3" />
      </svg>
      <span>{busy ? 'Opening…' : 'Admin'}</span>
    </button>
  );
}
