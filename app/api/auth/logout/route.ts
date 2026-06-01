import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { getSession } from '@/lib/auth/session';
import { buildLogoutUrl } from '@/lib/auth/oauth';
import { getOpenIdConfig } from '@/lib/shopify/customer-discovery';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(req: NextRequest) {
  const session = await getSession();
  const idToken = session.idToken;
  session.destroy();

  // Redirect through Shopify's end_session_endpoint so the upstream
  // session is also terminated (otherwise the next /api/auth/login would
  // silently re-issue tokens for the same customer).
  try {
    const openid = await getOpenIdConfig();
    if (openid.end_session_endpoint) {
      const postLogoutRedirectUri = new URL('/', req.url).toString();
      const logoutUrl = buildLogoutUrl({
        endSessionEndpoint: openid.end_session_endpoint,
        clientId: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
        idTokenHint: idToken,
        postLogoutRedirectUri,
      });
      return NextResponse.redirect(logoutUrl);
    }
  } catch (err) {
    logger.warn({ err }, 'auth/logout: discovery failed, redirecting to /');
  }

  return NextResponse.redirect(new URL('/', req.url));
}

export const GET = handle;
export const POST = handle;
