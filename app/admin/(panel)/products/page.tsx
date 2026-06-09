import Link from 'next/link';
import { readCms } from '@/lib/cms/store';
import { inr } from '@/lib/products';

export default async function AdminProductsPage() {
  const { products } = await readCms();

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Products</h1>
          <p>{products.length} admin-managed {products.length === 1 ? 'piece' : 'pieces'}.</p>
        </div>
        <Link href="/admin/products/new" className="adm-btn">+ New Product</Link>
      </div>

      {products.length === 0 ? (
        <div className="adm-panel" style={{ textAlign: 'center', padding: 48 }}>
          <p style={{ color: 'var(--muted)', marginBottom: 18 }}>
            No products yet. Create your first piece — it appears on the storefront immediately.
          </p>
          <Link href="/admin/products/new" className="adm-btn">+ New Product</Link>
        </div>
      ) : (
        <div className="adm-list">
          {products.map((p) => (
            <Link key={p.id} href={`/admin/products/${p.id}`} className="adm-list-item">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="adm-thumb" src={p.coverImage || p.images[0] || ''} alt="" />
              <div className="adm-li-grow">
                <div className="adm-li-name">{p.name}</div>
                <div className="adm-li-meta">{p.collection} · {inr(p.price)}</div>
              </div>
              {p.signature && <span className="adm-badge">Signature</span>}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
