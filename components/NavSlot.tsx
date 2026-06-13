import { getSession } from '@/lib/auth/session';
import { fetchCustomer } from '@/lib/shopify/customer-api';
import Nav from './Nav';

export default async function NavSlot() {
  const session = await getSession();
  let firstName: string | null = null;
  let email: string | null = null;
  if (session.accessToken) {
    try {
      const customer = await fetchCustomer(session.accessToken);
      firstName = customer.firstName;
      email = customer.emailAddress?.emailAddress ?? null;
    } catch {
      // Token invalid → render as logged-out. Don't redirect from a layout-mounted nav.
    }
  }
  return <Nav signedIn={Boolean(session.accessToken)} firstName={firstName} email={email} />;
}
