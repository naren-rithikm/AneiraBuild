import { redirect } from 'next/navigation';
import { getCustomerAccessTokenReadOnly } from '@/lib/auth/session';

/**
 * Protects every page under /account/*.
 *
 * Middleware does a cheap cookie-presence check at the edge — sufficient
 * to bounce anonymous users — but cannot decode the iron-session payload
 * without pulling iron-session into the Edge runtime. This layout adds
 * the real check: if the sealed cookie has no valid access token (or
 * is forged), `getCustomerAccessTokenReadOnly` returns null and we
 * redirect to /api/auth/login. Wraps every child page so the gate
 * cannot be skipped.
 */
export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const token = await getCustomerAccessTokenReadOnly();
  if (!token) {
    redirect('/api/auth/login?returnTo=/account');
  }
  return <>{children}</>;
}
