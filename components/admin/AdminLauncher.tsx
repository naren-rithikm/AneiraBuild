'use client';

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
  const [busy, setBusy] = useState(false);

  const launch = async () => {
    setBusy(true);
    try {
      // Best-effort mint the dev cookie. The route is open in dev regardless
      // (middleware + layout both skip the cookie gate when NODE_ENV !=
      // production), so even if the action fails for any reason we still
      // navigate — the panel will load.
      try {
        await devLoginAction();
      } catch {
        /* ignore — dev panel doesn't require auth */
      }
      // Hard navigation so the layout re-runs with the fresh cookie /
      // server-only env, instead of a soft client transition that can
      // miss server-component re-renders.
      window.location.href = '/admin';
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
