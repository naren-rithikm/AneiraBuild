import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import {
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
} from '@/lib/auth/pkce';

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

describe('generateCodeVerifier', () => {
  test('returns a base64url-safe string of length 43 (32 bytes encoded)', () => {
    const v = generateCodeVerifier();
    expect(v).toMatch(BASE64URL_RE);
    expect(v.length).toBe(43);
  });

  test('returns a different value on each call', () => {
    const a = generateCodeVerifier();
    const b = generateCodeVerifier();
    expect(a).not.toBe(b);
  });
});

describe('generateCodeChallenge', () => {
  test('returns base64url(SHA-256(verifier)) per RFC 7636 S256', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const expected = createHash('sha256').update(verifier).digest('base64url');
    expect(generateCodeChallenge(verifier)).toBe(expected);
  });

  test('is deterministic for the same input', () => {
    const verifier = generateCodeVerifier();
    expect(generateCodeChallenge(verifier)).toBe(generateCodeChallenge(verifier));
  });

  test('output is base64url-safe', () => {
    const challenge = generateCodeChallenge(generateCodeVerifier());
    expect(challenge).toMatch(BASE64URL_RE);
  });
});

describe('generateState', () => {
  test('returns a base64url-safe string of length 22 (16 bytes encoded)', () => {
    const s = generateState();
    expect(s).toMatch(BASE64URL_RE);
    expect(s.length).toBe(22);
  });

  test('returns a different value on each call', () => {
    expect(generateState()).not.toBe(generateState());
  });
});
