import Link from 'next/link';
import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchAddresses } from '@/lib/shopify/customer-api';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Addresses — Aneira' };

export default async function AddressesPage() {
  const addresses = await withCustomerAuth(fetchAddresses);

  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Your Addresses</span>
        <h1 className="h-display">Saved <em>delivery details</em>.</h1>
      </header>

      {addresses.length === 0 ? (
        <p className="account-empty">
          You'll see saved addresses here after your first purchase. Add an address at checkout to save it for next time.
        </p>
      ) : (
        <ul className="account-address-list reveal">
          {addresses.map((a) => (
            <li key={a.id} className="account-address-card">
              <div>
                {a.firstName} {a.lastName}
              </div>
              <div>{a.address1}</div>
              {a.address2 && <div>{a.address2}</div>}
              <div>
                {a.city}{a.zoneCode ? `, ${a.zoneCode}` : ''} {a.zip}
              </div>
              <div>{a.territoryCode}</div>
              {a.phoneNumber && <div>{a.phoneNumber}</div>}
            </li>
          ))}
        </ul>
      )}

      <p className="account-meta reveal">
        To edit or add an address, complete a checkout from the cart. Edit-from-account flow ships in a follow-up.
      </p>
      <p className="reveal">
        <Link className="btn btn--secondary" href="/account">Back to Account <span aria-hidden="true">→</span></Link>
      </p>
    </div>
  );
}
