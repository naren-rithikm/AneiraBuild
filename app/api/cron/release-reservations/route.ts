import { NextResponse } from 'next/server';
import { expireOldReservations } from '@/lib/inventory/reservations';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Vercel sets `user-agent: vercel-cron/1.0` on cron invocations. We
 * gate on that header. CRON_SECRET could harden this further (Bearer
 * auth) but Vercel's free tier doesn't reliably forward it, so we
 * keep the soft UA guard as the floor.
 */
function isAuthorizedCron(req: Request): boolean {
  const ua = req.headers.get('user-agent') ?? '';
  return /vercel-cron/i.test(ua);
}

export async function GET(req: Request): Promise<Response> {
  if (!isAuthorizedCron(req)) {
    return new NextResponse('forbidden', { status: 403 });
  }
  const count = await expireOldReservations();
  logger.info({ count }, 'cron: reservation expiry sweep');
  return NextResponse.json({ ok: true, expired: count });
}
