import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { fetchCustomer } from '@/lib/shopify/customer-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const session = await getSession();
  if (!session.accessToken) {
    return NextResponse.json(
      { signedIn: false },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  try {
    const customer = await fetchCustomer(session.accessToken);
    return NextResponse.json(
      {
        signedIn: true,
        firstName: customer.firstName,
        email: customer.emailAddress?.emailAddress ?? null,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch {
    return NextResponse.json(
      { signedIn: false },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
