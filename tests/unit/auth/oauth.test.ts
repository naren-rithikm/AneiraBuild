import { describe, expect, test } from 'vitest';
import {
  buildAuthorizeUrl,
  buildLogoutUrl,
  buildTokenExchangeBody,
  buildRefreshTokenBody,
  parseTokenResponse,
} from '@/lib/auth/oauth';

describe('buildAuthorizeUrl', () => {
  test('includes all required PKCE / OAuth2 params', () => {
    const url = buildAuthorizeUrl({
      authorizationEndpoint: 'https://aneira.myshopify.com/authentication/oauth/authorize',
      clientId: 'shp_test_client',
      redirectUri: 'https://aneira.com/api/auth/callback',
      state: 'abc',
      codeChallenge: 'xyz',
      nonce: 'nnn',
    });
    const u = new URL(url);
    expect(u.searchParams.get('client_id')).toBe('shp_test_client');
    expect(u.searchParams.get('response_type')).toBe('code');
    expect(u.searchParams.get('redirect_uri')).toBe('https://aneira.com/api/auth/callback');
    expect(u.searchParams.get('scope')).toBe('openid email customer-account-api:full');
    expect(u.searchParams.get('state')).toBe('abc');
    expect(u.searchParams.get('code_challenge')).toBe('xyz');
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('nonce')).toBe('nnn');
  });

  test('honors a custom scope', () => {
    const url = buildAuthorizeUrl({
      authorizationEndpoint: 'https://aneira.myshopify.com/auth',
      clientId: 'c',
      redirectUri: 'https://x.com/cb',
      state: 's',
      codeChallenge: 'cc',
      scope: 'openid email',
    });
    expect(new URL(url).searchParams.get('scope')).toBe('openid email');
  });
});

describe('buildTokenExchangeBody', () => {
  test('builds urlencoded body for grant_type=authorization_code', () => {
    const body = buildTokenExchangeBody({
      clientId: 'c',
      redirectUri: 'https://x.com/cb',
      code: 'auth-code',
      codeVerifier: 'v',
    });
    const params = new URLSearchParams(body);
    expect(params.get('grant_type')).toBe('authorization_code');
    expect(params.get('client_id')).toBe('c');
    expect(params.get('redirect_uri')).toBe('https://x.com/cb');
    expect(params.get('code')).toBe('auth-code');
    expect(params.get('code_verifier')).toBe('v');
  });
});

describe('buildRefreshTokenBody', () => {
  test('builds urlencoded body for grant_type=refresh_token', () => {
    const body = buildRefreshTokenBody({
      clientId: 'c',
      refreshToken: 'r',
    });
    const params = new URLSearchParams(body);
    expect(params.get('grant_type')).toBe('refresh_token');
    expect(params.get('client_id')).toBe('c');
    expect(params.get('refresh_token')).toBe('r');
  });
});

describe('parseTokenResponse', () => {
  test('accepts well-formed body', () => {
    const r = parseTokenResponse({
      access_token: 'a',
      refresh_token: 'r',
      id_token: 'i',
      expires_in: 3600,
      token_type: 'Bearer',
    });
    expect(r.access_token).toBe('a');
    expect(r.refresh_token).toBe('r');
    expect(r.id_token).toBe('i');
    expect(r.expires_in).toBe(3600);
  });

  test('rejects missing access_token', () => {
    expect(() => parseTokenResponse({ expires_in: 3600 })).toThrow();
  });

  test('rejects non-positive expires_in', () => {
    expect(() =>
      parseTokenResponse({ access_token: 'a', expires_in: 0 })
    ).toThrow();
  });

  test('rejects negative expires_in', () => {
    expect(() =>
      parseTokenResponse({ access_token: 'a', expires_in: -1 })
    ).toThrow();
  });
});

describe('buildLogoutUrl', () => {
  test('appends id_token_hint and post_logout_redirect_uri', () => {
    const url = buildLogoutUrl({
      endSessionEndpoint: 'https://aneira.myshopify.com/authentication/logout',
      idTokenHint: 'idtok',
      postLogoutRedirectUri: 'https://aneira.com/',
    });
    const u = new URL(url);
    expect(u.searchParams.get('id_token_hint')).toBe('idtok');
    expect(u.searchParams.get('post_logout_redirect_uri')).toBe('https://aneira.com/');
  });

  test('omits id_token_hint when not provided', () => {
    const url = buildLogoutUrl({
      endSessionEndpoint: 'https://aneira.myshopify.com/authentication/logout',
      postLogoutRedirectUri: 'https://aneira.com/',
    });
    const u = new URL(url);
    expect(u.searchParams.has('id_token_hint')).toBe(false);
  });
});
