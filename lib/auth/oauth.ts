/**
 * Pure helpers for the Customer Account API OAuth2 + PKCE flow.
 *
 * These functions never touch I/O so they're cheap to test and reuse from
 * Route Handlers, Middleware, and tests with mocked fetch.
 */

import { z } from 'zod';

const DEFAULT_SCOPE = 'openid email customer-account-api:full';

export interface AuthorizeUrlInput {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  nonce?: string;
  scope?: string;
  locale?: string;
}

export function buildAuthorizeUrl(input: AuthorizeUrlInput): string {
  const u = new URL(input.authorizationEndpoint);
  u.searchParams.set('client_id', input.clientId);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('redirect_uri', input.redirectUri);
  u.searchParams.set('scope', input.scope ?? DEFAULT_SCOPE);
  u.searchParams.set('state', input.state);
  u.searchParams.set('code_challenge', input.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  if (input.nonce) u.searchParams.set('nonce', input.nonce);
  if (input.locale) u.searchParams.set('ui_locales', input.locale);
  return u.toString();
}

export interface TokenExchangeBodyInput {
  clientId: string;
  redirectUri: string;
  code: string;
  codeVerifier: string;
}

export function buildTokenExchangeBody(input: TokenExchangeBodyInput): string {
  return new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    code: input.code,
    code_verifier: input.codeVerifier,
  }).toString();
}

export interface RefreshTokenBodyInput {
  clientId: string;
  refreshToken: string;
}

export function buildRefreshTokenBody(input: RefreshTokenBodyInput): string {
  return new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: input.clientId,
    refresh_token: input.refreshToken,
  }).toString();
}

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  expires_in: z.number().int().positive(),
  token_type: z.string().optional(),
  scope: z.string().optional(),
});

export type TokenResponse = z.infer<typeof TokenResponseSchema>;

export function parseTokenResponse(raw: unknown): TokenResponse {
  return TokenResponseSchema.parse(raw);
}

export interface LogoutUrlInput {
  endSessionEndpoint: string;
  postLogoutRedirectUri: string;
  idTokenHint?: string;
  /** OIDC RP-Initiated Logout 1.0 — providers use this to scope
   * `post_logout_redirect_uri` validation. */
  clientId?: string;
}

export function buildLogoutUrl(input: LogoutUrlInput): string {
  const u = new URL(input.endSessionEndpoint);
  if (input.clientId) u.searchParams.set('client_id', input.clientId);
  if (input.idTokenHint) u.searchParams.set('id_token_hint', input.idTokenHint);
  u.searchParams.set('post_logout_redirect_uri', input.postLogoutRedirectUri);
  return u.toString();
}
