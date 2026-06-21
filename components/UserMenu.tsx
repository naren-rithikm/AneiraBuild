'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

export default function UserMenu({
  firstName,
  email,
}: {
  firstName: string | null;
  email: string | null;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const display = firstName?.trim() || email?.split('@')[0] || 'Account';

  // Audit A6 — Esc to close. Click-outside was already handled by the
  // nav-user-overlay below. Restore focus to the trigger on close so
  // a keyboard user keeps their place in the tab order.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="nav-user-wrap">
      <button
        type="button"
        ref={triggerRef}
        className="nav-user"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((s) => !s)}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <circle cx="9" cy="6" r="3.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M2 17c0-3.5 3-6 7-6s7 2.5 7 6" stroke="currentColor" strokeWidth="1.2" />
        </svg>
        <span className="nav-user-name">{display}</span>
      </button>
      {open && (
        <>
          <div className="nav-user-overlay" onClick={() => setOpen(false)} />
          <ul className="nav-user-menu" role="menu">
            <li><Link href="/account" onClick={() => setOpen(false)}>Overview</Link></li>
            <li><Link href="/account/orders" onClick={() => setOpen(false)}>Orders</Link></li>
            <li><Link href="/account/addresses" onClick={() => setOpen(false)}>Addresses</Link></li>
            <li><Link href="/account/profile" onClick={() => setOpen(false)}>Profile</Link></li>
            <li><Link href="/account/wishlist" onClick={() => setOpen(false)}>Wishlist</Link></li>
            <li className="sep" />
            {/* Plain <a> — same reason as SignInButton: /api/auth/logout
                is a route handler that 307-redirects through Shopify.
                <Link> would have the Next router stall for ~2s before
                the browser actually navigates. */}
            <li><a href="/api/auth/logout">Sign out</a></li>
          </ul>
        </>
      )}
    </div>
  );
}
