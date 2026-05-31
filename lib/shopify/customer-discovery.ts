/**
 * Shopify Customer Account API — OAuth2 + PKCE discovery.
 *
 * Per Shopify's authenticate-customers documentation, the OpenID
 * configuration is served from the STOREFRONT domain
 * (`https://{shop}.myshopify.com/.well-known/openid-configuration`),
 * NOT from `shopify.com/authentication/{shop_id}`.
 *
 * The Customer Account GraphQL endpoint itself is shop-specific and
 * comes from `env.SHOPIFY_CUSTOMER_ACCOUNT_API_URL` (read from the
 * Headless app config in Shopify Admin) — there is no public well-known
 * document that exposes it.
 *
 * Reference:
 *   https://shopify.dev/docs/storefronts/headless/building-with-the-customer-account-api/authenticate-customers
 */

import 'server-only';
import { env } from '@/lib/env';

export type OpenIdConfig = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
};

const OPENID_TTL_MS = 60 * 60 * 1000;

let _openIdConfig: OpenIdConfig | null = null;
let _openIdConfigExpiresAt = 0;

function shopOrigin(): string {
  return `https://${env.SHOPIFY_STORE_DOMAIN}`;
}

export async function getOpenIdConfig(): Promise<OpenIdConfig> {
  if (_openIdConfig && Date.now() < _openIdConfigExpiresAt) {
    return _openIdConfig;
  }
  const url = `${shopOrigin()}/.well-known/openid-configuration`;
  const res = await fetch(url, { next: { revalidate: 3600 } });
  if (!res.ok) {
    throw new Error(
      `OpenID discovery failed: ${res.status} ${res.statusText} at ${url}`
    );
  }
  _openIdConfig = (await res.json()) as OpenIdConfig;
  _openIdConfigExpiresAt = Date.now() + OPENID_TTL_MS;
  return _openIdConfig;
}

/** Internal — for tests only. Resets the discovery cache. */
export function __resetOpenIdConfigCache(): void {
  _openIdConfig = null;
  _openIdConfigExpiresAt = 0;
}
