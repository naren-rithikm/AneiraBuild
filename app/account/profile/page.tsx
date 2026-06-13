import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchCustomer } from '@/lib/shopify/customer-api';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile — Aneira' };

export default async function ProfilePage() {
  const customer = await withCustomerAuth(fetchCustomer);

  return (
    <div className="container account-wrap">
      <header className="reveal">
        <span className="label">Your Profile</span>
        <h1 className="h-display"><em>Who</em> we know you as.</h1>
      </header>

      <dl className="account-profile reveal">
        <div><dt>First name</dt><dd>{customer.firstName ?? '—'}</dd></div>
        <div><dt>Last name</dt><dd>{customer.lastName ?? '—'}</dd></div>
        <div><dt>Email</dt><dd>{customer.emailAddress?.emailAddress ?? '—'}</dd></div>
        <div><dt>Phone</dt><dd>{customer.phoneNumber?.phoneNumber ?? '—'}</dd></div>
      </dl>

      <p className="account-meta reveal">
        To update your name, email, or phone, edit your profile in your Shopify account (link from sign-in screen). Edit-in-place flow ships in a follow-up.
      </p>
    </div>
  );
}
