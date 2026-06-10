import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { env } from '@/lib/env';

/**
 * Lightweight admin auth — independent of the Shopify customer iron-session.
 *
 *   ADMIN_PASSWORD_HASH    bcrypt hash of the admin password (≥60 chars).
 *   ADMIN_SESSION_SECRET   HS256 secret for signing the admin JWT cookie.
 *
 * In production, BOTH must be set. Without them, `verifyAdminPassword` and
 * `createAdminToken` refuse to operate — login returns "Admin not configured"
 * and existing tokens fail verification on the next request. In dev / test,
 * if a hash is unset we still refuse to verify (no implicit default password)
 * but the bound JWT secret falls back to a deterministic-but-warned dev value
 * so other test code that mints tokens directly does not break.
 *
 * Generate a hash via `npm run admin:hash <password>`.
 */

export const ADMIN_COOKIE = 'aneira_admin';

function adminConfigured(): boolean {
  return Boolean(env.ADMIN_PASSWORD_HASH && env.ADMIN_SESSION_SECRET);
}

function secretKey(): Uint8Array {
  const s = env.ADMIN_SESSION_SECRET;
  if (!s) {
    if (env.NODE_ENV === 'production') {
      throw new Error('Admin not configured: ADMIN_SESSION_SECRET missing');
    }
    // Deterministic dev fallback so token verification stays stable across
    // hot reloads. NEVER used in production — guard above blocks that path.
    return new TextEncoder().encode(
      'dev-only-admin-secret-set-ADMIN_SESSION_SECRET-to-override'
    );
  }
  return new TextEncoder().encode(s);
}

/**
 * True only when the operator has actually configured admin credentials.
 * UI uses this to decide whether to even render the login form or to show a
 * "Set ADMIN_PASSWORD_HASH + ADMIN_SESSION_SECRET to enable admin" notice.
 */
export function isAdminConfigured(): boolean {
  return adminConfigured();
}

/**
 * Returns true when the supplied password matches the configured bcrypt hash.
 * Returns false on any mismatch, missing hash, or bcrypt error.
 */
export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (!env.ADMIN_PASSWORD_HASH) return false;
  try {
    return await bcrypt.compare(password, env.ADMIN_PASSWORD_HASH);
  } catch {
    return false;
  }
}

export async function createAdminToken(): Promise<string> {
  return new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(secretKey());
}

export async function verifyAdminToken(
  token: string | undefined
): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    return payload.role === 'admin';
  } catch {
    return false;
  }
}
