import 'server-only';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

/**
 * Minimal Cashfree Payment Gateway (PG) client — server-only.
 *
 * Flow (Cashfree "Orders" API + JS SDK v3):
 *   1. createOrder() → returns a `payment_session_id`.
 *   2. The browser hands that session id to the Cashfree JS SDK, which opens
 *      the hosted checkout and (on completion) redirects to our return_url.
 *   3. getOrder() verifies the final `order_status` server-side before we
 *      trust the payment.
 *
 * Env-gated: when the keys are absent the whole module reports
 * `isCashfreeConfigured() === false` and callers fall back to a stub
 * response (mirrors the Shiprocket pattern) so the site builds + runs with
 * no keys.
 *
 * Docs: https://www.cashfree.com/docs/api-reference/payments/latest/orders
 */

const API_VERSION = '2023-08-01';

function baseUrl(): string {
  return env.CASHFREE_MODE === 'production'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';
}

/** True when both Cashfree credentials are present. */
export function isCashfreeConfigured(): boolean {
  return Boolean(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY);
}

/** Which environment ('sandbox' | 'production') the SDK should open. */
export function cashfreeMode(): 'sandbox' | 'production' {
  return env.CASHFREE_MODE;
}

/**
 * Audit fix — refuse to call the Cashfree API on Vercel production
 * unless CASHFREE_MODE is EXPLICITLY set. If the operator forgot to
 * configure it, the default 'sandbox' would silently route real
 * customer payments to a test account that's never billed (or worse,
 * to someone else's sandbox). VERCEL_ENV is what Vercel sets per
 * deployment ('production' | 'preview' | 'development'); checking
 * the raw env (not env.CASHFREE_MODE which is post-default) lets us
 * detect the "operator forgot to set it" case.
 *
 * Local dev + preview deploys + the build step all skip this gate.
 */
function guardProductionMode(): void {
  if (
    process.env.VERCEL_ENV === 'production' &&
    !process.env.CASHFREE_MODE
  ) {
    throw new Error(
      'CASHFREE_MODE must be explicitly set to "sandbox" or "production" on prod. ' +
        'Set it in Vercel env vars + redeploy.',
    );
  }
}

function authHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-api-version': API_VERSION,
    'x-client-id': env.CASHFREE_APP_ID as string,
    'x-client-secret': env.CASHFREE_SECRET_KEY as string,
  };
}

export type CashfreeCustomer = {
  id: string;
  name: string;
  email: string;
  phone: string;
};

export type CreateOrderInput = {
  orderId: string;
  amount: number;
  customer: CashfreeCustomer;
  returnUrl: string;
  /** Optional free-form note carried on the Cashfree order (e.g. cart summary). */
  note?: string;
};

export type CreateOrderResult = {
  orderId: string;
  paymentSessionId: string;
};

/**
 * Create a Cashfree order and return its payment_session_id. Throws on any
 * non-2xx so the route can surface a clean error. Callers must check
 * `isCashfreeConfigured()` first.
 */
export async function createOrder(
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  if (!isCashfreeConfigured()) throw new Error('Cashfree credentials missing');
  guardProductionMode();
  const resp = await fetch(`${baseUrl()}/orders`, {
    method: 'POST',
    headers: authHeaders(),
    cache: 'no-store',
    body: JSON.stringify({
      order_id: input.orderId,
      order_amount: Number(input.amount.toFixed(2)),
      order_currency: 'INR',
      customer_details: {
        customer_id: input.customer.id,
        customer_name: input.customer.name,
        customer_email: input.customer.email,
        customer_phone: input.customer.phone,
      },
      order_meta: {
        return_url: input.returnUrl,
      },
      order_note: input.note?.slice(0, 200),
    }),
  });

  const json = (await resp.json().catch(() => ({}))) as {
    payment_session_id?: string;
    order_id?: string;
    message?: string;
  };
  if (!resp.ok || !json.payment_session_id) {
    logger.warn(
      { status: resp.status, message: json.message },
      'cashfree: createOrder failed'
    );
    throw new Error(json.message || `Cashfree create order failed (${resp.status})`);
  }
  return {
    orderId: json.order_id ?? input.orderId,
    paymentSessionId: json.payment_session_id,
  };
}

export type OrderStatus = {
  orderId: string;
  status: string; // PAID | ACTIVE | EXPIRED | TERMINATED | …
  amount: number | null;
  paid: boolean;
};

/** Fetch the authoritative order status from Cashfree. */
export async function getOrder(orderId: string): Promise<OrderStatus> {
  if (!isCashfreeConfigured()) throw new Error('Cashfree credentials missing');
  guardProductionMode();
  const resp = await fetch(`${baseUrl()}/orders/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers: authHeaders(),
    cache: 'no-store',
  });
  const json = (await resp.json().catch(() => ({}))) as {
    order_status?: string;
    order_amount?: number;
    message?: string;
  };
  if (!resp.ok || !json.order_status) {
    throw new Error(json.message || `Cashfree order lookup failed (${resp.status})`);
  }
  return {
    orderId,
    status: json.order_status,
    amount: typeof json.order_amount === 'number' ? json.order_amount : null,
    paid: json.order_status === 'PAID',
  };
}
