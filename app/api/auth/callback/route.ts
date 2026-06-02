import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { getSession } from '@/lib/auth/session';
import {
  buildTokenExchangeBody,
  parseTokenResponse,
} from '@/lib/auth/oauth';
import { verifyIdToken } from '@/lib/auth/id-token';
import { getOpenIdConfig } from '@/lib/shopify/customer-discovery';
import { safeReturnTo } from '@/lib/auth/return-to';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function loginErrorRedirect(req: NextRequest, code: string) {
  const url = new URL('/account', req.url);
  url.searchParams.set('login_error', code);
  return NextResponse.redirect(url);
}

async function clearOauthState(session: Awaited<ReturnType<typeof getSession>>) {
  if (session.oauth) {
    session.oauth = undefined;
    await session.save();
  }
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const errorParam = req.nextUrl.searchParams.get('error');

  const session = await getSession();

  if (errorParam) {
    logger.info({ err: errorParam }, 'auth/callback: provider returned error');
    await clearOauthState(session);
    return loginErrorRedirect(req, errorParam);
  }
  if (!code || !state) {
    await clearOauthState(session);
    return loginErrorRedirect(req, 'missing_params');
  }

  const oauth = session.oauth;
  if (!oauth) {
    return loginErrorRedirect(req, 'no_oauth_state');
  }
  if (oauth.state !== state) {
    logger.warn('auth/callback: state mismatch (possible CSRF)');
    session.destroy();
    return loginErrorRedirect(req, 'state_mismatch');
  }

  try {
    const openid = await getOpenIdConfig();
    const body = buildTokenExchangeBody({
      clientId: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
      redirectUri: env.SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI,
      code,
      codeVerifier: oauth.codeVerifier,
    });

    const res = await fetch(openid.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    });

    if (!res.ok) {
      logger.warn(
        { status: res.status },
        'auth/callback: token exchange failed'
      );
      session.destroy();
      return loginErrorRedirect(req, 'token_exchange_failed');
    }

    let parsed;
    try {
      parsed = parseTokenResponse(await res.json());
    } catch (err) {
      logger.warn({ err }, 'auth/callback: malformed token response');
      session.destroy();
      return loginErrorRedirect(req, 'malformed_token');
    }

    // Shopify Customer Account API returns id_token for `openid` scope. A
    // missing id_token means we cannot derive the customerId — refuse to
    // produce a half-authenticated session.
    if (!parsed.id_token) {
      logger.warn(
        'auth/callback: token response missing id_token — cannot derive customerId'
      );
      session.destroy();
      return loginErrorRedirect(req, 'id_token_missing');
    }

    let customerId: string;
    try {
      const verified = await verifyIdToken(parsed.id_token, oauth.nonce);
      customerId = verified.customerId;
    } catch (err) {
      logger.warn({ err }, 'auth/callback: id_token verify failed');
      session.destroy();
      return loginErrorRedirect(req, 'id_token_invalid');
    }

    session.accessToken = parsed.access_token;
    session.refreshToken = parsed.refresh_token;
    session.idToken = parsed.id_token;
    session.expiresAt = Date.now() + parsed.expires_in * 1000;
    session.customerId = customerId;
    session.oauth = undefined;
    await session.save();

    const returnTo = safeReturnTo(oauth.returnTo ?? null);
    return NextResponse.redirect(new URL(returnTo, req.url));
  } catch (err) {
    logger.error({ err }, 'auth/callback: unexpected error');
    session.destroy();
    return loginErrorRedirect(req, 'unexpected');
  }
}
