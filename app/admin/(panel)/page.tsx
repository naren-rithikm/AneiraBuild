import Link from 'next/link';
import { readCms } from '@/lib/cms/store';
import {
  DEFAULT_COLLECTIONS,
  DEFAULT_JOURNALS,
  DEFAULT_TESTIMONIALS,
  DEFAULT_TRUST
} from '@/lib/cms/public';

export default async function AdminDashboard() {
  const data = await readCms();
  const cards = [
    {
      href: '/admin/products',
      title: 'Products',
      count: data.products.length,
      desc: 'Add or edit pieces — specs, photos, cover image, price.'
    },
    {
      href: '/admin/banner',
      title: 'Hero Banner',
      count: data.hero ? 'Edited' : 'Default',
      desc: 'Headline, buttons and background of the homepage hero.'
    },
    {
      href: '/admin/journals',
      title: 'Journal',
      count: (data.journals ?? DEFAULT_JOURNALS).length,
      desc: 'Story posts shown in the Journal section.'
    },
    {
      href: '/admin/testimonials',
      title: 'Testimonials',
      count: (data.testimonials ?? DEFAULT_TESTIMONIALS).length,
      desc: 'Customer review quotes on the homepage.'
    },
    {
      href: '/admin/collections',
      title: 'Collections',
      count: (data.collections ?? DEFAULT_COLLECTIONS).length,
      desc: 'The four collection cards and their images.'
    },
    {
      href: '/admin/trust',
      title: 'Trust Strip',
      count: (data.trust ?? DEFAULT_TRUST).length,
      desc: 'The “quietly promised” guarantees grid.'
    },
    {
      href: '/admin/metal-prices',
      title: 'Gold / Silver Rates',
      count: data.metalPrices?.show ? 'Live' : 'Hidden',
      desc: 'Daily metal rates and the public rate bar toggle.'
    }
  ];

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Dashboard</h1>
          <p>Manage everything that appears on the storefront.</p>
        </div>
        <Link href="/admin/products/new" className="adm-btn">
          + New Product
        </Link>
      </div>
      <div className="adm-grid">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="adm-card">
            <div className="adm-card-count">{c.count}</div>
            <h3>{c.title}</h3>
            <p>{c.desc}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
