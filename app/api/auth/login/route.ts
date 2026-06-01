import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { getSession } from '@/lib/auth/session';
import {
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
} from '@/lib/auth/pkce';
import { buildAuthorizeUrl } from '@/lib/auth/oauth';
import { getOpenIdConfig } from '@/lib/shopify/customer-discovery';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function safeReturnTo(raw: string | null): string {
  if (!raw) return '/account';
  // Only allow relative paths so we cannot be tricked into open-redirecting
  // a user to a third-party site.
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/account';
  return raw;
}

export async function GET(req: NextRequest) {
  try {
    const returnTo = safeReturnTo(req.nextUrl.searchParams.get('returnTo'));
    const openid = await getOpenIdConfig();

    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);
    const state = generateState();
    const nonce = generateState();

    const session = await getSession();
    session.oauth = { state, codeVerifier, nonce, returnTo };
    await session.save();

    const url = buildAuthorizeUrl({
      authorizationEndpoint: openid.authorization_endpoint,
      clientId: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
      redirectUri: env.SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI,
      state,
      codeChallenge,
      nonce,
    });

    return NextResponse.redirect(url);
  } catch (err) {
    logger.error({ err }, 'auth/login: failed to build authorize URL');
    return new NextResponse('Login unavailable', { status: 503 });
  }
}
