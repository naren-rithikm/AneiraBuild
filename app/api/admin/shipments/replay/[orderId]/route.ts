/**
 * Admin-only shipment replay endpoint.
 *
 *   POST /api/admin/shipments/replay/<orderId>
 *
 * Re-runs the Shiprocket pipeline using the stored invoice
 * webhook_payload. Useful when:
 *   - Initial Shiprocket order creation failed (pickup-name typo,
 *     pincode unserviceable on first try, …)
 *   - AWB assignment failed (chosen courier rejected, weight wrong)
 *   - Label / manifest generation timed out
 *
 * Auth: same cookie-based admin session + dev bypass as the rest of
 * the panel (lib/cms/auth).
 */

import 'server-only';
import { cookies } from 'next/headers';
import {
  ADMIN_COOKIE,
  isDevAdminBypass,
  verifyAdminToken,
} from '@/lib/cms/auth';
import { replayShipmentForOrder } from '@/lib/shiprocket/orchestrate';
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
  { params }: { params: { orderId: string } },
): Promise<Response> {
  if (!(await requireAdmin())) {
    return new Response('Unauthorised', { status: 401 });
  }
  const orderId = (params.orderId || '').trim();
  if (!orderId || !/^[0-9A-Za-z_-]{1,40}$/.test(orderId)) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Invalid order id' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    );
  }

  logger.info({ orderId }, 'admin: shipment replay requested');
  const result = await replayShipmentForOrder(orderId);
  return new Response(JSON.stringify(result), {
    status: result.ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json' },
  });
}
