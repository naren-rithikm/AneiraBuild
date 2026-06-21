/**
 * Customer-facing invoice download.
 *
 *   GET /api/invoices/<orderId>/download
 *
 * Flow:
 *   1. Require a valid customer session (Shopify Customer Account API).
 *   2. Look up the invoice row by order_id.
 *   3. Authorisation: the order's customer_email MUST match the signed
 *      -in customer's email. Otherwise a curious user who guesses an
 *      order id could download someone else's invoice. We do not leak
 *      the existence of the invoice in the 403 response — it is the
 *      same shape as the 404 path.
 *   4. Mint a 10-minute signed URL via Supabase Storage and 302
 *      redirect the browser to it.
 *
 * Why 302 instead of streaming the bytes: PDF bytes through a Vercel
 * function counts toward the response budget and re-renders eagerly
 * on every request. The signed URL goes direct to Supabase CDN.
 */

import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { withCustomerAuth } from '@/lib/auth/server-helpers';
import { fetchCustomer } from '@/lib/shopify/customer-api';
import { signedInvoiceUrl } from '@/lib/invoices/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  { params }: { params: { orderId: string } }
): Promise<Response> {
  const orderId = (params.orderId || '').trim();
  if (!orderId || !/^[0-9A-Za-z_-]{1,40}$/.test(orderId)) {
    return new Response('Not found', { status: 404 });
  }

  // Step 1: require auth, then resolve the customer's email.
  let customerEmail: string;
  try {
    const customer = await withCustomerAuth((token) => fetchCustomer(token));
    customerEmail = customer.emailAddress?.emailAddress?.toLowerCase().trim() ?? '';
    if (!customerEmail) {
      return new Response('Sign in required', { status: 401 });
    }
  } catch {
    return new Response('Sign in required', { status: 401 });
  }

  // Step 2: look up the row.
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('invoices')
    .select('pdf_path, customer_email, status')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) {
    logger.warn(
      { err: error.message, orderId },
      'invoices: download lookup failed'
    );
    return new Response('Not found', { status: 404 });
  }
  if (!data || !data.pdf_path) {
    // Either no invoice has been issued (still pending), or no row.
    // Treat both as 404 to the customer; the operator monitors row
    // states in the Supabase Studio.
    return new Response('Not found', { status: 404 });
  }

  // Step 3: ownership check. Use case-insensitive equality.
  if ((data.customer_email ?? '').toLowerCase().trim() !== customerEmail) {
    logger.warn(
      { orderId, requester: customerEmail },
      'invoices: download ownership mismatch'
    );
    return new Response('Not found', { status: 404 });
  }

  // Step 4: sign + redirect.
  const url = await signedInvoiceUrl(data.pdf_path);
  if (!url) {
    return new Response('Download unavailable', { status: 502 });
  }
  return Response.redirect(url, 302);
}
