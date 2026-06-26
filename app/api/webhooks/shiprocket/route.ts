/**
 * Inbound Shiprocket status webhook.
 *
 *   POST /api/webhooks/shiprocket
 *
 * Shiprocket calls this endpoint when a shipment status changes
 * (pickup scheduled, in transit, out for delivery, delivered, RTO).
 * We look up the shipments row by `awb_code`, map the Shiprocket
 * status to our enum, and persist + record the full payload for
 * audit.
 *
 * Auth: shared secret in the `x-api-key` header — set in Shiprocket
 * Dashboard → Webhooks. In dev we accept requests without a header
 * so the operator can curl-test from the local terminal.
 *
 * Reply 200 always (after persisting). Shiprocket retries on non-2xx
 * so any logic error here would spam the queue; we log + swallow.
 */

import { env } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { mapShiprocketStatus } from '@/lib/shiprocket/orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  // Auth — shared secret. Required in prod; optional in dev.
  if (env.NODE_ENV === 'production') {
    const apiKey = req.headers.get('x-api-key');
    if (!env.SHIPROCKET_WEBHOOK_TOKEN) {
      logger.error('shiprocket inbound: SHIPROCKET_WEBHOOK_TOKEN env missing');
      return new Response('Server misconfigured', { status: 500 });
    }
    if (apiKey !== env.SHIPROCKET_WEBHOOK_TOKEN) {
      logger.warn(
        { gotHeader: Boolean(apiKey) },
        'shiprocket inbound: bad x-api-key',
      );
      return new Response('Unauthorised', { status: 401 });
    }
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    logger.warn('shiprocket inbound: invalid JSON');
    return new Response('Bad request', { status: 400 });
  }

  // Body shape per Shiprocket Webhook docs — fields vary by event
  // but always carry `awb` + `current_status` (+ `status_id` numeric).
  const awb =
    typeof body.awb === 'string'
      ? body.awb
      : typeof body.awb_code === 'string'
        ? body.awb_code
        : '';
  if (!awb) {
    logger.warn({ keys: Object.keys(body) }, 'shiprocket inbound: no awb in payload');
    return new Response('Missing awb', { status: 400 });
  }

  const rawStatus =
    typeof body.current_status === 'string'
      ? body.current_status
      : typeof body.status === 'string'
        ? body.status
        : undefined;
  const statusId =
    typeof body.status_id === 'number'
      ? body.status_id
      : typeof body.status_id === 'string'
        ? Number(body.status_id)
        : undefined;

  const mapped = mapShiprocketStatus(rawStatus, statusId);

  const supabase = getSupabase();
  const update: Record<string, unknown> = {
    webhook_payload: body,
    updated_at: new Date().toISOString(),
  };
  if (mapped) update.status = mapped;

  const { error } = await supabase
    .from('shipments')
    .update(update)
    .eq('awb_code', awb);
  if (error) {
    logger.error(
      { err: error.message, awb },
      'shiprocket inbound: shipments update failed',
    );
    // Still 200 — Shiprocket would retry on 5xx + our update could
    // be idempotently re-applied, but we don't want a retry storm
    // while the DB is down. Operator sees this in logs.
    return new Response('OK (logged)', { status: 200 });
  }

  logger.info(
    { awb, rawStatus, statusId, mapped },
    'shiprocket inbound: status update',
  );
  return new Response('OK', { status: 200 });
}
