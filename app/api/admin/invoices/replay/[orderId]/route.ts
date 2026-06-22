/**
 * Admin-only invoice replay endpoint.
 *
 *   POST /api/admin/invoices/replay/<orderId>
 *
 * Re-runs the invoice render → upload → email pipeline using the
 * stored `webhook_payload` on the invoices row. Useful when:
 *   - The original render failed mid-flight (Resend down, Supabase
 *     bucket missing, missing metafields fixed since).
 *   - The customer didn't receive the email (typo, bounced inbox)
 *     and the operator wants to resend.
 *
 * Auth: same cookie-based admin session as the rest of the panel
 * (lib/cms/auth). In dev / preview, isDevAdminBypass() lets the
 * operator hit this without configuring a password.
 */

import 'server-only';
import { cookies } from 'next/headers';
import {
  ADMIN_COOKIE,
  isDevAdminBypass,
  verifyAdminToken,
} from '@/lib/cms/auth';
import { replayInvoiceForOrder } from '@/lib/invoices/orchestrate';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function requireAdmin(): Promise<boolean> {
  if (isDevAdminBypass()) return true;
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE)?.value;
  return verifyAdminToken(token);
}

export async function POST(
  _req: Request,
  { params }: { params: { orderId: string } }
): Promise<Response> {
  if (!(await requireAdmin())) {
    return new Response('Unauthorised', { status: 401 });
  }

  const orderId = (params.orderId || '').trim();
  if (!orderId || !/^[0-9A-Za-z_-]{1,40}$/.test(orderId)) {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid order id' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  logger.info({ orderId }, 'admin: invoice replay requested');
  const result = await replayInvoiceForOrder(orderId);
  return new Response(JSON.stringify(result), {
    status: result.ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json' },
  });
}
