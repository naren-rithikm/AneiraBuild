import { NextResponse } from 'next/server';
import { headers, cookies } from 'next/headers';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { rateLimiter } from '@/lib/rate-limit';
import {
  createOrder,
  getOrder,
  isCashfreeConfigured,
  cashfreeMode,
} from '@/lib/cashfree/client';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { CART_COOKIE, fetchCart } from '@/lib/shopify/cart';
import { getCustomerAccessTokenInRouteHandler } from '@/lib/auth/session';
import { fetchCustomer } from '@/lib/shopify/customer-api';
import { getRedis } from '@/lib/upstash';

// Node runtime (Cashfree calls + logger/pino aren't Edge-safe). Pin to Mumbai
// for proximity to the Indian customer base + Cashfree's infra.
export const runtime = 'nodejs';
export const preferredRegion = 'bom1';
export const dynamic = 'force-dynamic';

const checkoutLimiter = rateLimiter({ windowMs: 60_000, max: 10, prefix: 'checkout' });

/**
 * Audit fix — body no longer carries `amount` or `customer.email`. The
 * amount is rebuilt server-side from the Shopify cart cookie so the
 * customer can't tamper with it via devtools. Email comes from the
 * signed-in Customer Account API session, not the form. Name + phone
 * stay (operator needs them on the Cashfree receipt + Shiprocket
 * shipment) but are validation-only.
 */
const bodySchema = z.object({
  customer: z.object({
    name: z.string().trim().min(1).max(120),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9]{10}$/, 'Enter a 10-digit mobile number'),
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

/**
 * Persist `orderId → customerEmail` mapping so the GET status endpoint
 * can verify the polling customer actually owns the order. 24h TTL is
 * enough — Cashfree sessions expire well before that. Falls back to a
 * no-op in dev (without Upstash); GET then can't enforce ownership
 * but POST itself is still auth-gated so an attacker can't create an
 * order on someone else's behalf.
 */
async function rememberOwner(orderId: string, email: string): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  await redis.set(`checkout:owner:${orderId}`, email, { ex: 24 * 60 * 60 });
}

async function lookupOwner(orderId: string): Promise<string | null> {
  const redis = getRedis();
  if (!redis) return null;
  const v = await redis.get<string>(`checkout:owner:${orderId}`);
  return typeof v === 'string' ? v : null;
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

  // Audit fix — require a signed-in Customer Account API session. Before
  // this, an anonymous caller could POST and trigger a Cashfree order
  // even though our UI hides the checkout from guests.
  const accessToken = await getCustomerAccessTokenInRouteHandler();
  if (!accessToken) {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }

  let customerEmail = '';
  try {
    const customer = await fetchCustomer(accessToken);
    customerEmail = customer.emailAddress?.emailAddress?.toLowerCase().trim() ?? '';
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'checkout: customer profile fetch failed',
    );
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }
  if (!customerEmail) {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await req.json());
  } catch (err) {
    const msg = err instanceof z.ZodError ? err.errors[0]?.message : 'Invalid request';
    return NextResponse.json({ error: msg ?? 'Invalid request' }, { status: 400 });
  }

  // Audit fix — re-derive the order total from the Shopify cart cookie.
  // The cart is authoritative because Shopify is our source of truth for
  // line item pricing; the client can't tamper with this. If the cart
  // is empty or missing we 400 so the UI can prompt the user to add
  // items before paying.
  const cookieStore = await cookies();
  const cartId = cookieStore.get(CART_COOKIE)?.value;
  if (!cartId) {
    return NextResponse.json(
      { error: 'Cart is empty. Add an item before paying.' },
      { status: 400 },
    );
  }
  const cart = await fetchCart(cartId, { buyerIp: ip });
  if (!cart || cart.lines.nodes.length === 0) {
    return NextResponse.json(
      { error: 'Cart is empty. Add an item before paying.' },
      { status: 400 },
    );
  }
  const amountRupees = Number(cart.cost.totalAmount.amount);
  if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
    logger.warn({ cartId, amount: cart.cost.totalAmount }, 'checkout: invalid cart total');
    return NextResponse.json(
      { error: 'Cart total invalid. Please refresh and try again.' },
      { status: 400 },
    );
  }
  if (cart.cost.totalAmount.currencyCode !== 'INR') {
    logger.warn(
      { cartId, currency: cart.cost.totalAmount.currencyCode },
      'checkout: non-INR cart',
    );
    return NextResponse.json(
      { error: 'Only INR payments are supported.' },
      { status: 400 },
    );
  }

  // Audit fix — crypto.randomUUID for an unguessable order id. The
  // previous `Date.now()-Math.random()` shape was partially predictable
  // (allowed enumeration of recent orders by guessing the timestamp).
  const orderId = `ANE-${randomUUID()}`;
  const origin = siteOrigin(req.url);

  try {
    const result = await createOrder({
      orderId,
      amount: amountRupees,
      customer: {
        // Cashfree customer_id must be alphanumeric; derive a stable-ish id.
        id: `cust_${parsed.customer.phone}`,
        name: parsed.customer.name,
        email: customerEmail,
        phone: parsed.customer.phone,
      },
      // Cashfree appends ?order_id=… to the return URL.
      returnUrl: `${origin}/checkout/status?order_id={order_id}`,
      note: parsed.note,
    });

    // Remember which customer owns this Cashfree order so the GET
    // status route can enforce that only they poll it.
    await rememberOwner(result.orderId, customerEmail);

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

  // Audit fix — require sign-in + ownership. Without this any caller
  // could poll any orderId + read amounts, payment methods, customer
  // email back. We compare the polling customer's email against the
  // mapping we persisted at POST time.
  const accessToken = await getCustomerAccessTokenInRouteHandler();
  if (!accessToken) {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }
  let pollerEmail = '';
  try {
    const customer = await fetchCustomer(accessToken);
    pollerEmail = customer.emailAddress?.emailAddress?.toLowerCase().trim() ?? '';
  } catch {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }
  if (!pollerEmail) {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  }

  const ownerEmail = await lookupOwner(orderId);
  if (ownerEmail && ownerEmail !== pollerEmail) {
    // Same shape as 404 so an attacker can't tell whether the orderId
    // exists or just isn't theirs.
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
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
