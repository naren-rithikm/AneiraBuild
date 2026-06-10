import 'server-only';
import { cookies } from 'next/headers';
import {
  ADMIN_COOKIE,
  isDevAdminBypass,
  verifyAdminToken,
} from '@/lib/cms/auth';
import { env } from '@/lib/env';

export type AdminRole = 'editor' | 'owner';

/**
 * RBAC gate for admin actions.
 *
 *   - `editor`: any caller with a valid admin cookie. Default for
 *     content edits (banners, edits, FAQ, policies, etc.).
 *   - `owner`: caller's username appears in `env.ADMIN_OWNERS` (CSV).
 *     Required for audit viewer, history restore, destructive ops.
 *
 * Dev mode (`isDevAdminBypass()` true) always grants the requested role.
 *
 * Returns the resolved actor username so callers can pass it to
 * `logAdminAction`. Throws with a brand-safe message on denial.
 */
export async function requireAdmin(role: AdminRole = 'editor'): Promise<string> {
  if (isDevAdminBypass()) {
    return env.ADMIN_USERNAME;
  }
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  const ok = await verifyAdminToken(token);
  if (!ok) {
    throw new Error('Not authorised.');
  }
  if (role === 'owner') {
    const actor = env.ADMIN_USERNAME;
    const owners = env.ADMIN_OWNERS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!owners.includes(actor)) {
      throw new Error('Owner role required.');
    }
  }
  return env.ADMIN_USERNAME;
}

/** Get the resolved actor name (cosmetic — for audit log entries). */
export function getActor(): string {
  return env.ADMIN_USERNAME;
}
