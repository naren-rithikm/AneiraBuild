'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { logoutAction } from '@/actions/admin';

const LINKS = [
  { href: '/admin', label: 'Dashboard', exact: true },
  { href: '/admin/products', label: 'Products' },
  { href: '/admin/banner', label: 'Hero Banner' },
  { href: '/admin/banners', label: 'Campaign Banners' },
  { href: '/admin/journals', label: 'Journal cards' },
  { href: '/admin/edits', label: 'Editorial Edits' },
  { href: '/admin/testimonials', label: 'Testimonials' },
  { href: '/admin/collections', label: 'Collections' },
  { href: '/admin/trust', label: 'Trust Strip' },
  { href: '/admin/metal-prices', label: 'Gold / Silver Rates' },
  { href: '/admin/faq', label: 'FAQ' },
  { href: '/admin/policies', label: 'Policies' },
  { href: '/admin/atelier', label: 'Atelier' },
  { href: '/admin/maison', label: 'Maison' },
  { href: '/admin/care', label: 'Care Guides' },
  { href: '/admin/press', label: 'Press' },
  { href: '/admin/media', label: 'Media Library' },
  { href: '/admin/history', label: 'History' },
  { href: '/admin/audit', label: 'Audit Log' }
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(href + '/');

  return (
    <div className="adm">
      <div className="adm-wrap">
        <aside className="adm-side">
          <div className="adm-brand">Aneira</div>
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={'adm-nav-link' + (isActive(l.href, l.exact) ? ' active' : '')}
            >
              {l.label}
            </Link>
          ))}
          <div className="adm-side-spacer" />
          <Link href="/" target="_blank" className="adm-view-site adm-nav-link">
            View site ↗
          </Link>
          <button className="adm-logout" onClick={() => logoutAction()}>
            Sign out
          </button>
        </aside>
        <main className="adm-main">{children}</main>
      </div>
    </div>
  );
}
