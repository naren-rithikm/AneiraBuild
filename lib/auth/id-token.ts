/**
 * Shopify Customer Account API id_token verification via JWKS.
 *
 * Verifies signature against the shop's published JWKS, checks issuer +
 * audience, and returns the customer subject. JWKS is fetched lazily and
 * cached by `jose` itself (refresh on key rollover is handled internally
 * up to the configured cache lifetime).
 */

import 'server-only';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { env } from '@/lib/env';
import { getOpenIdConfig } from '@/lib/shopify/customer-discovery';

let _jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let _jwksUri: string | null = null;

async function getJwks() {
  const openid = await getOpenIdConfig();
  if (_jwks && _jwksUri === openid.jwks_uri) return { jwks: _jwks, openid };
  _jwks = createRemoteJWKSet(new URL(openid.jwks_uri));
  _jwksUri = openid.jwks_uri;
  return { jwks: _jwks, openid };
}

export interface VerifiedIdToken {
  customerId: string;
  email?: string;
  payload: JWTPayload;
}

export async function verifyIdToken(
  idToken: string,
  expectedNonce?: string
): Promise<VerifiedIdToken> {
  const { jwks, openid } = await getJwks();
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: openid.issuer,
    audience: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
  });
  const sub = payload.sub;
  if (!sub) throw new Error('id_token missing sub claim');
  if (expectedNonce !== undefined) {
    if (typeof payload.nonce !== 'string' || payload.nonce !== expectedNonce) {
      throw new Error('id_token nonce mismatch');
    }
  }
  const email = typeof payload.email === 'string' ? payload.email : undefined;
  return { customerId: sub, email, payload };
}

/** Internal — for tests only. Resets the cached JWKS so the next verify
 * call re-resolves the URI (used when discovery cache is reset). */
export function __resetJwksCache(): void {
  _jwks = null;
  _jwksUri = null;
}
