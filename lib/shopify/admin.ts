import 'server-only';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

/**
 * Shopify Admin API client. Used by the dynamic-pricing recompute job
 * to update variant.price on every product when metal rates change.
 *
 * Separate from the Storefront client (lib/shopify/client.ts) by design:
 *   - different host (`/admin/api/...` vs `/api/2026-04/graphql.json`)
 *   - different auth header (`X-Shopify-Access-Token` vs
 *     `X-Shopify-Storefront-Access-Token`)
 *   - different blast radius — Admin token can READ + WRITE the entire
 *     store. Storefront token is read-only catalog + cart.
 *
 * Calls THROW on misconfiguration / network failure / GraphQL errors so
 * the recompute job can record per-variant failures cleanly. Callers
 * decide how to surface — the admin pricing page shows a
 * "configuration error" banner; the recompute log records the error.
 */

export class ShopifyAdminConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShopifyAdminConfigError';
  }
}

export class ShopifyAdminApiError extends Error {
  readonly status: number;
  readonly userErrors?: unknown;
  constructor(message: string, status: number, userErrors?: unknown) {
    super(message);
    this.name = 'ShopifyAdminApiError';
    this.status = status;
    this.userErrors = userErrors;
  }
}

export interface AdminGraphqlResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: Record<string, unknown> }>;
  extensions?: { cost?: { actualQueryCost: number; throttleStatus: unknown } };
}

function adminEndpoint(): string {
  const domain = env.SHOPIFY_STORE_DOMAIN;
  const version = env.SHOPIFY_ADMIN_API_VERSION;
  return `https://${domain}/admin/api/${version}/graphql.json`;
}

export function isAdminApiConfigured(): boolean {
  return Boolean(
    env.SHOPIFY_ADMIN_API_TOKEN &&
      env.SHOPIFY_STORE_DOMAIN &&
      env.SHOPIFY_STORE_DOMAIN !== 'stub.myshopify.com'
  );
}

/**
 * Execute a GraphQL document against the Admin API. The Admin API
 * returns 200 OK with a `userErrors` array even on logical failures
 * (e.g. price below 0); callers MUST inspect the response payload's
 * `userErrors` field for any mutation.
 *
 * `errors` on the top-level response indicates a request-level failure
 * (auth, throttle, syntax) — we throw `ShopifyAdminApiError`.
 */
// Throttle / transient-error retry policy. Shopify Admin REST uses a
// leaky-bucket throttle; under burst load a request returns 429 with
// `Retry-After` (seconds). 5xx is also retryable. We retry ONCE — more
// risks Vercel function timeout on top of the bucket recovery wait.
const RETRY_AFTER_DEFAULT_MS = 2_000;
const RETRY_AFTER_MAX_MS = 10_000;

function parseRetryAfterMs(value: string | null): number {
  if (!value) return RETRY_AFTER_DEFAULT_MS;
  const seconds = Number(value.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) return RETRY_AFTER_DEFAULT_MS;
  return Math.min(seconds * 1000, RETRY_AFTER_MAX_MS);
}

function isRetryableStatus(status: number): boolean {
  // 429 throttle; 502/503/504 transient backend; not 5xx in general
  // (500 may be a deterministic query error we don't want to repeat).
  return status === 429 || status === 502 || status === 503 || status === 504;
}

export async function shopifyAdminFetch<TData, TVars extends Record<string, unknown> = Record<string, unknown>>(
  query: string,
  variables?: TVars,
  opts: { signal?: AbortSignal; retried?: boolean } = {}
): Promise<AdminGraphqlResponse<TData>> {
  if (!env.SHOPIFY_ADMIN_API_TOKEN) {
    throw new ShopifyAdminConfigError(
      'SHOPIFY_ADMIN_API_TOKEN is not set. Admin API calls are unavailable.'
    );
  }

  const url = adminEndpoint();
  const startMs = Date.now();
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': env.SHOPIFY_ADMIN_API_TOKEN,
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: opts.signal,
      // Admin API responses are dynamic — never cache.
      cache: 'no-store',
    });
  } catch (err) {
    logger.error({ err, url }, 'shopify-admin: network fetch failed');
    throw new ShopifyAdminApiError(
      err instanceof Error ? err.message : 'network failure',
      0
    );
  }

  const elapsedMs = Date.now() - startMs;

  if (!res.ok) {
    let body = '';
    try {
      body = await res.text();
    } catch {
      // ignore
    }
    logger.warn(
      { status: res.status, elapsedMs, body: body.slice(0, 500) },
      'shopify-admin: non-2xx response'
    );

    if (isRetryableStatus(res.status) && !opts.retried) {
      const waitMs = parseRetryAfterMs(res.headers.get('retry-after'));
      logger.warn(
        { status: res.status, waitMs },
        'shopify-admin: transient failure, retrying once'
      );
      await new Promise((r) => setTimeout(r, waitMs));
      return shopifyAdminFetch<TData, TVars>(query, variables, {
        ...opts,
        retried: true,
      });
    }

    throw new ShopifyAdminApiError(
      `Admin API returned ${res.status}`,
      res.status
    );
  }

  const json = (await res.json()) as AdminGraphqlResponse<TData>;
  if (json.errors && json.errors.length > 0) {
    logger.warn(
      { errors: json.errors, elapsedMs },
      'shopify-admin: GraphQL request-level errors'
    );
    throw new ShopifyAdminApiError(
      json.errors.map((e) => e.message).join('; '),
      res.status,
      json.errors
    );
  }

  logger.debug(
    { elapsedMs, cost: json.extensions?.cost },
    'shopify-admin: request ok'
  );
  return json;
}
