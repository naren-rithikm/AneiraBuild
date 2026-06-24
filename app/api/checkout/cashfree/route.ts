import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { z } from 'zod';
import { rateLimiter } from '@/lib/rate-limit';
import {
  createOrder,
  getOrder,
  isCashfreeConfigured,
  cashfreeMode,
} from '@/lib/cashfree/client';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

// Node runtime (Cashfree calls + logger/pino aren't Edge-safe). Pin to Mumbai
// for proximity to the Indian customer base + Cashfree's infra.
export const runtime = 'nodejs';
export const preferredRegion = 'bom1';
export const dynamic = 'force-dynamic';

const checkoutLimiter = rateLimiter({ windowMs: 60_000, max: 10, prefix: 'checkout' });

const bodySchema = z.object({
  amount: z.number().positive().max(100_000_000),
  customer: z.object({
    name: z.string().trim().min(1).max(120),
    email: z.string().email(),
    phone: z.string().trim().regex(/^[0-9]{10}$/, 'Enter a 10-digit mobile number'),
  }),
  note: z.string().max(200).optional(),
});

async function getIp(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? 'anonymous';
}

function siteOrigin(reqUrl: string): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  if (configured && !configured.includes('localhost')) return configured;
  return new URL(reqUrl).origin;
}

/** Create a Cashfree order → returns the payment_session_id for the JS SDK. */
export async function POST(req: Request): Promise<Response> {
  const ip = await getIp();
  const rl = await checkoutLimiter.check(ip);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many attempts. Try again shortly.' }, { status: 429 });
  }

  // Env-gated: no keys → stub mode. The client shows a clear "payment not
  // configured" notice rather than a broken SDK call.
  if (!isCashfreeConfigured()) {
    return NextResponse.json({ configured: false });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await req.json());
  } catch (err) {
    const msg = err instanceof z.ZodError ? err.errors[0]?.message : 'Invalid request';
    return NextResponse.json({ error: msg ?? 'Invalid request' }, { status: 400 });
  }

  const orderId = `ANE-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const origin = siteOrigin(req.url);

  try {
    const result = await createOrder({
      orderId,
      amount: parsed.amount,
      customer: {
        // Cashfree customer_id must be alphanumeric; derive a stable-ish id.
        id: `cust_${parsed.customer.phone}`,
        name: parsed.customer.name,
        email: parsed.customer.email,
        phone: parsed.customer.phone,
      },
      // Cashfree appends ?order_id=… to the return URL.
      returnUrl: `${origin}/checkout/status?order_id={order_id}`,
      note: parsed.note,
    });
    return NextResponse.json({
      configured: true,
      paymentSessionId: result.paymentSessionId,
      orderId: result.orderId,
      mode: cashfreeMode(),
    });
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'checkout: Cashfree order creation failed'
    );
    return NextResponse.json(
      { error: 'Could not start payment. Please try again.' },
      { status: 502 }
    );
  }
}

/** Verify a Cashfree order's final status (called by /checkout/status). */
export async function GET(req: Request): Promise<Response> {
  if (!isCashfreeConfigured()) {
    return NextResponse.json({ configured: false });
  }
  const orderId = new URL(req.url).searchParams.get('order_id');
  if (!orderId) {
    return NextResponse.json({ error: 'Missing order_id' }, { status: 400 });
  }
  try {
    const status = await getOrder(orderId);
    return NextResponse.json({ configured: true, ...status });
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err), orderId },
      'checkout: Cashfree status lookup failed'
    );
    return NextResponse.json({ error: 'Could not verify payment.' }, { status: 502 });
  }
}
