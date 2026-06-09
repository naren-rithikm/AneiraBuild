import { SignJWT, jwtVerify } from 'jose';

/**
 * Lightweight admin auth — independent of the Shopify customer iron-session.
 *
 *   ADMIN_PASSWORD        the password typed on /admin/login
 *   ADMIN_SESSION_SECRET  secret used to sign the session cookie
 *
 * Both fall back to dev defaults so the panel works with no .env on a local
 * machine. CHANGE THESE before exposing the site publicly.
 */

export const ADMIN_COOKIE = 'aneira_admin';
const DEV_PASSWORD = 'aneira-admin';
const DEV_SECRET = 'aneira-dev-admin-secret-change-me-please-32+';

export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD || DEV_PASSWORD;
}

function secretKey(): Uint8Array {
  const s =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.IRON_SESSION_PASSWORD ||
    DEV_SECRET;
  return new TextEncoder().encode(s);
}

/** True only when the operator has set real credentials. */
export function usingDefaultCredentials(): boolean {
  return !process.env.ADMIN_PASSWORD;
}

export async function createAdminToken(): Promise<string> {
  return new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(secretKey());
}

export async function verifyAdminToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    return payload.role === 'admin';
  } catch {
    return false;
  }
}
