import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { env } from '@/lib/env';

/**
 * Admin auth.
 *
 *   ADMIN_PASSWORD_HASH    bcrypt hash of the admin password (≥60 chars).
 *   ADMIN_SESSION_SECRET   HS256 secret for the admin JWT cookie.
 *
 * Behaviour:
 *   - production with both vars set    → strict bcrypt verify + JWT.
 *   - production without vars          → login refused ("not configured").
 *   - dev / test / preview             → passwordless. Any login attempt
 *     succeeds; cookie presence alone authenticates the admin. The
 *     floating "Admin" launcher on the storefront jumps straight in.
 *
 * The dev-only relaxation is gated on `NODE_ENV !== 'production'`, so
 * deployments to Vercel / a prod-like host keep the strict path automatically.
 */

export const ADMIN_COOKIE = 'aneira_admin';

export function isDevAdminBypass(): boolean {
  return env.NODE_ENV !== 'production';
}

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
 * In dev: always true (auth is bypassed).
 * In prod: only true when both ADMIN_PASSWORD_HASH and ADMIN_SESSION_SECRET
 * are present in the env.
 */
export function isAdminConfigured(): boolean {
  if (isDevAdminBypass()) return true;
  return adminConfigured();
}

/**
 * Returns true when the supplied password matches the configured bcrypt hash.
 * In dev, every non-empty password passes (the panel is meant to be friction-free
 * during local iteration; the floating Admin button skips the form entirely).
 */
export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (isDevAdminBypass()) return password.length > 0;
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
    // Pin algorithm explicitly. jose defaults already reject `alg:none`,
    // but allowing the verifier to negotiate becomes a confusion vector
    // the day we ever migrate to RS256 — pinning now closes that door.
    const { payload } = await jwtVerify(token, secretKey(), {
      algorithms: ['HS256'],
    });
    return payload.role === 'admin';
  } catch {
    return false;
  }
}
