/**
 * id_token JWKS verification tests.
 *
 * Generates a synthetic RS256 key pair, mounts it through a mocked
 * `getOpenIdConfig` so `createRemoteJWKSet` reads the public JWK from a
 * stubbed fetch. Exercises happy path + every constraint failure.
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

type SigningKey = CryptoKey | Uint8Array;

const ISSUER = 'https://aneira.myshopify.com';
const AUDIENCE = 'stub_client_id';
const NONCE = 'fixed-nonce-for-test';

type Keys = {
  privateKey: SigningKey;
  publicJwk: Record<string, unknown>;
};

async function mintKeys(kid = 'test-key-1'): Promise<Keys> {
  const { privateKey, publicKey } = await generateKeyPair('RS256', {
    extractable: true,
  });
  const publicJwk = (await exportJWK(publicKey)) as Record<string, unknown>;
  publicJwk.kid = kid;
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  return { privateKey: privateKey as SigningKey, publicJwk };
}

async function signIdToken(
  privateKey: SigningKey,
  overrides: { iss?: string; aud?: string; sub?: string; nonce?: string; email?: string } = {},
  kid = 'test-key-1'
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    nonce: overrides.nonce,
    email: overrides.email,
  })
    .setProtectedHeader({ alg: 'RS256', kid })
    .setIssuer(overrides.iss ?? ISSUER)
    .setAudience(overrides.aud ?? AUDIENCE)
    .setSubject(overrides.sub ?? 'gid://shopify/Customer/42')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);
}

async function setup() {
  const keys = await mintKeys();

  vi.doMock('@/lib/shopify/customer-discovery', () => ({
    getOpenIdConfig: vi.fn(async () => ({
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      jwks_uri: `${ISSUER}/.well-known/jwks.json`,
    })),
    __resetOpenIdConfigCache: vi.fn(),
  }));

  const fetchSpy = vi.fn(async (_url: string) =>
    new Response(JSON.stringify({ keys: [keys.publicJwk] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  );
  vi.stubGlobal('fetch', fetchSpy);

  // Import id-token AFTER mocks so it picks up the mocked discovery.
  const mod = await import('@/lib/auth/id-token');
  mod.__resetJwksCache();
  return { keys, mod, fetchSpy };
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('@/lib/shopify/customer-discovery');
});

describe('verifyIdToken — happy path', () => {
  test('returns customerId + email on valid token', async () => {
    const { keys, mod } = await setup();
    const idToken = await signIdToken(keys.privateKey, {
      email: 'buyer@example.com',
    });
    const verified = await mod.verifyIdToken(idToken);
    expect(verified.customerId).toBe('gid://shopify/Customer/42');
    expect(verified.email).toBe('buyer@example.com');
  });
});

describe('verifyIdToken — signature + claim failures', () => {
  test('rejects token signed by a DIFFERENT key', async () => {
    const { mod } = await setup();
    // Mint a separate key pair and sign — the JWKS only has the first
    // pair's public key, so verification fails.
    const other = await mintKeys('other-key');
    const badToken = await signIdToken(other.privateKey, {}, 'other-key');
    await expect(mod.verifyIdToken(badToken)).rejects.toThrow();
  });

  test('rejects wrong issuer', async () => {
    const { keys, mod } = await setup();
    const token = await signIdToken(keys.privateKey, {
      iss: 'https://attacker.example.com',
    });
    await expect(mod.verifyIdToken(token)).rejects.toThrow();
  });

  test('rejects wrong audience', async () => {
    const { keys, mod } = await setup();
    const token = await signIdToken(keys.privateKey, { aud: 'other_client' });
    await expect(mod.verifyIdToken(token)).rejects.toThrow();
  });

  test('rejects missing sub claim', async () => {
    const { keys, mod } = await setup();
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(keys.privateKey);
    await expect(mod.verifyIdToken(token)).rejects.toThrow(/sub/);
  });
});

describe('verifyIdToken — nonce', () => {
  test('accepts matching nonce', async () => {
    const { keys, mod } = await setup();
    const idToken = await signIdToken(keys.privateKey, { nonce: NONCE });
    const verified = await mod.verifyIdToken(idToken, NONCE);
    expect(verified.customerId).toBe('gid://shopify/Customer/42');
  });

  test('rejects mismatched nonce', async () => {
    const { keys, mod } = await setup();
    const idToken = await signIdToken(keys.privateKey, { nonce: 'attacker' });
    await expect(mod.verifyIdToken(idToken, NONCE)).rejects.toThrow(/nonce/);
  });

  test('rejects missing nonce when one is expected', async () => {
    const { keys, mod } = await setup();
    const idToken = await signIdToken(keys.privateKey, {});
    await expect(mod.verifyIdToken(idToken, NONCE)).rejects.toThrow(/nonce/);
  });

  test('skips nonce check when caller does not pass one', async () => {
    const { keys, mod } = await setup();
    const idToken = await signIdToken(keys.privateKey, {});
    const verified = await mod.verifyIdToken(idToken);
    expect(verified.customerId).toBe('gid://shopify/Customer/42');
  });
});
