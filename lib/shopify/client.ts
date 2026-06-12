import 'server-only';
import {
  createStorefrontApiClient,
  type ClientResponse,
} from '@shopify/storefront-api-client';
import { env } from '@/lib/env';

let _client: ReturnType<typeof createStorefrontApiClient> | null = null;

/**
 * Remove duplicate `fragment <Name> on <Type> { ... }` definitions, keeping the
 * first occurrence of each name. Our fragments compose by string interpolation
 * (e.g. ProductFullFragment embeds VariantFragment AND MoneyFragment, while
 * VariantFragment ALSO embeds MoneyFragment), so the assembled query can define
 * the same fragment twice — which Shopify rejects with
 * `Fragment name "X" must be unique`. Deduping here lets fragments stay simply
 * self-contained without every composite having to track transitive embeds.
 */
export function dedupeFragments(query: string): string {
  const FRAGMENT_HEAD = /fragment\s+([A-Za-z_]\w*)\s+on\s+[A-Za-z_]\w*\s*\{/;
  const seen = new Set<string>();
  let out = '';
  let rest = query;
  for (;;) {
    const m = FRAGMENT_HEAD.exec(rest);
    if (!m) {
      out += rest;
      break;
    }
    const headStart = m.index;
    out += rest.slice(0, headStart); // preserve text before this fragment
    // Brace-match from the opening `{` to find the full fragment block.
    let depth = 0;
    let j = headStart + m[0].length - 1; // index of the opening brace
    for (; j < rest.length; j++) {
      const c = rest[j];
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
    }
    const block = rest.slice(headStart, j);
    if (!seen.has(m[1])) {
      seen.add(m[1]);
      out += block;
    }
    rest = rest.slice(j);
  }
  return out;
}

export function getStorefrontClient() {
  if (_client) return _client;
  _client = createStorefrontApiClient({
    storeDomain: `https://${env.SHOPIFY_STORE_DOMAIN}`,
    apiVersion: env.SHOPIFY_STOREFRONT_API_VERSION,
    publicAccessToken: env.SHOPIFY_STOREFRONT_API_TOKEN,
    clientName: 'aneira-next',
    retries: 2,
  });
  return _client;
}

export interface StorefrontRequestOptions {
  variables?: Record<string, unknown>;
  /**
   * Forwards the buyer's IP via `Shopify-Storefront-Buyer-IP` so the
   * Storefront API attributes rate-limit cost to the buyer instead of
   * the egress IP. REQUIRED for any server-side request initiated on
   * behalf of an end user — without it, Vercel's egress IP burns through
   * the Storefront budget under load.
   */
  buyerIp?: string;
}

export async function storefrontRequest<TData = unknown>(
  query: string,
  options: StorefrontRequestOptions = {}
): Promise<ClientResponse<TData>> {
  const client = getStorefrontClient();
  const headers: Record<string, string> = {};
  if (options.buyerIp) {
    headers['Shopify-Storefront-Buyer-IP'] = options.buyerIp;
  }
  return client.request<TData>(dedupeFragments(query), {
    variables: options.variables,
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  }) as Promise<ClientResponse<TData>>;
}

/**
 * Best-effort error message extraction from a Storefront API response.
 *
 * Upstream `ResponseErrors` is `{ networkStatusCode?, message?, graphQLErrors?: any[], response? }`.
 * Top-level `message` is set on network / transport errors; per-query GraphQL
 * errors land in `graphQLErrors[]`. Either, both, or neither may be present.
 */
export function shopifyErrorMessage(
  errors: ClientResponse['errors'] | undefined,
  fallback = 'Storefront API error'
): string {
  if (!errors) return fallback;
  if (errors.message) return errors.message;
  const first = errors.graphQLErrors?.[0];
  if (first && typeof first === 'object' && 'message' in first) {
    const m = (first as { message?: unknown }).message;
    if (typeof m === 'string' && m.length > 0) return m;
  }
  if (errors.networkStatusCode) return `Storefront API ${errors.networkStatusCode}`;
  return fallback;
}
