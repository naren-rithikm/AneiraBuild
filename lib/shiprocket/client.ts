import 'server-only';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

const BASE_URL = 'https://apiv2.shiprocket.in/v1/external';

type CachedToken = { token: string; expiresAt: number };
let cached: CachedToken | null = null;
let inflightTokenPromise: Promise<string> | null = null;

/**
 * Returns true if Shiprocket creds are configured. When false, callers
 * should fall back to stub-mode behaviour (assume serviceable + 3-day ETA).
 */
export function isShiprocketConfigured(): boolean {
  return Boolean(env.SHIPROCKET_EMAIL && env.SHIPROCKET_PASSWORD);
}

async function fetchToken(): Promise<string> {
  if (!env.SHIPROCKET_EMAIL || !env.SHIPROCKET_PASSWORD) {
    throw new Error('Shiprocket credentials missing');
  }
  const resp = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: env.SHIPROCKET_EMAIL,
      password: env.SHIPROCKET_PASSWORD,
    }),
    cache: 'no-store',
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Shiprocket auth ${resp.status}: ${text.slice(0, 120)}`);
  }
  const json = (await resp.json()) as { token?: string };
  if (!json.token) throw new Error('Shiprocket auth: token missing in response');
  return json.token;
}

/**
 * Get a valid Shiprocket access token. Cached for 24h (Shiprocket tokens
 * expire after ~10 days). Single-flight via promise dedupe — multiple
 * concurrent callers share one network round-trip.
 */
async function getToken(): Promise<string> {
  const now = Date.now();
  if (cached && cached.expiresAt > now + 60_000) {
    return cached.token;
  }
  if (inflightTokenPromise) return inflightTokenPromise;
  inflightTokenPromise = (async () => {
    try {
      const token = await fetchToken();
      cached = { token, expiresAt: now + env.SHIPROCKET_TOKEN_TTL_MS };
      return token;
    } finally {
      inflightTokenPromise = null;
    }
  })();
  return inflightTokenPromise;
}

/** Test-only — reset the cached token so tests can re-trigger fetch. */
export function __resetShiprocketTokenCache(): void {
  cached = null;
  inflightTokenPromise = null;
}

/**
 * Authenticated GET with auto-retry on 401 (token may have been
 * invalidated mid-flight). Returns parsed JSON.
 */
export async function shiprocketGet<T>(
  path: string,
  params: Record<string, string | number> = {},
): Promise<T> {
  const tryOnce = async (token: string): Promise<Response> => {
    const url = new URL(`${BASE_URL}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    return fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  };

  let token = await getToken();
  let resp = await tryOnce(token);
  if (resp.status === 401) {
    logger.info('shiprocket: 401, invalidating token + retry');
    cached = null;
    token = await getToken();
    resp = await tryOnce(token);
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Shiprocket ${path} ${resp.status}: ${text.slice(0, 120)}`);
  }
  return (await resp.json()) as T;
}

/**
 * Authenticated POST with the same 401-retry behaviour as
 * `shiprocketGet`. Used for every write endpoint: order creation,
 * AWB assignment, label/manifest generation, pickup scheduling.
 *
 * On non-2xx we throw with the response body included so the
 * orchestrator's catch can persist a human-readable error on the
 * shipments row. Body kept under 300 chars — Shiprocket error
 * payloads are usually a few lines + we don't want logs flooded with
 * full HTML error pages.
 */
export async function shiprocketPost<T>(
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  const tryOnce = async (token: string): Promise<Response> => {
    return fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  };

  let token = await getToken();
  let resp = await tryOnce(token);
  if (resp.status === 401) {
    logger.info({ path }, 'shiprocket POST: 401, invalidating token + retry');
    cached = null;
    token = await getToken();
    resp = await tryOnce(token);
  }
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(
      `Shiprocket POST ${path} ${resp.status}: ${text.slice(0, 300)}`,
    );
  }
  return (await resp.json()) as T;
}
