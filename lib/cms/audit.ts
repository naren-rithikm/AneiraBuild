import 'server-only';
import { headers } from 'next/headers';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { getClientIp } from '@/lib/client-ip';

export type AuditEntry = {
  actor: string | null;
  action: string;
  target: string;
  diff?: unknown;
};

/**
 * Append one entry to the admin_audit table. NEVER throws. If the
 * Supabase write fails (e.g. table missing, network), the failure is
 * logged and silently swallowed so the primary admin write succeeds.
 *
 * Call AFTER the primary write completes — audit log is a side-channel,
 * not a transactional guarantee.
 */
export async function logAdminAction(entry: AuditEntry): Promise<void> {
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      // Dev / unconfigured: skip silently.
      return;
    }
    const h = await headers();
    const rawIp = await getClientIp();
    const ip = rawIp === 'anonymous' ? null : rawIp;
    const ua = h.get('user-agent') ?? null;

    const supabase = getSupabase();
    const { error } = await supabase.from('admin_audit').insert({
      actor: entry.actor,
      action: entry.action,
      target: entry.target,
      diff: entry.diff ?? null,
      ip,
      ua,
    });
    if (error) {
      logger.warn(
        { err: error.message, action: entry.action, target: entry.target },
        'audit: insert failed (swallowed)'
      );
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'audit: unexpected failure (swallowed)'
    );
  }
}

export type AuditRow = {
  id: number;
  actor: string | null;
  action: string;
  target: string;
  diff: unknown;
  ip: string | null;
  ua: string | null;
  created_at: string;
};

export type ListAuditOpts = {
  limit?: number; // default 100, max 500
  offset?: number;
  action?: string; // filter
  target?: string; // filter (LIKE pattern allowed via target%)
  actor?: string; // filter
  since?: string; // ISO datetime
};

/**
 * Read recent audit entries. Server-only. Returns [] on Supabase missing
 * or query failure (with a warn log).
 */
export async function listAudit(opts: ListAuditOpts = {}): Promise<AuditRow[]> {
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return [];
    const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
    const offset = Math.max(opts.offset ?? 0, 0);
    const supabase = getSupabase();
    let q = supabase
      .from('admin_audit')
      .select('id, actor, action, target, diff, ip, ua, created_at')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (opts.action) q = q.eq('action', opts.action);
    if (opts.actor) q = q.eq('actor', opts.actor);
    if (opts.target) q = q.like('target', `${opts.target}%`);
    if (opts.since) q = q.gte('created_at', opts.since);
    const { data, error } = await q;
    if (error) {
      logger.warn({ err: error.message }, 'audit: listAudit failed');
      return [];
    }
    return (data ?? []) as AuditRow[];
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'audit: listAudit unexpected failure'
    );
    return [];
  }
}
