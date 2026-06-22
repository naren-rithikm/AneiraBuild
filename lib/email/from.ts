/**
 * Compose the RFC 5322 "From" header value for every Resend send.
 *
 * Returns either the bare mailbox (`rahul@aneira.co`) or a
 * display-name form (`Aneira <rahul@aneira.co>`) depending on whether
 * EMAIL_FROM_NAME is set. The bare-mailbox path keeps existing dev
 * flows working without any new env var; the display-name path lets
 * the brand name surface in the recipient's inbox UI for a luxury-grade
 * sender presentation.
 *
 * Returns null when EMAIL_FROM itself is not configured — callers
 * (lib/invoices/send.ts, actions/*.ts) silently no-op in that case
 * to preserve the existing dev-friendly behaviour.
 *
 * Name quoting: RFC 5322 allows unquoted display names that contain
 * only atom chars. Any of `" , < > @ ; : \ ( ) [ ] /` requires a
 * quoted string. We quote conservatively whenever the name contains
 * anything beyond letters / digits / spaces / hyphens / dots — a
 * small over-approximation that keeps every Mail-client renderer
 * happy.
 */

import 'server-only';
import { env } from '@/lib/env';

const UNQUOTED_NAME_ALLOWED = /^[A-Za-z0-9 .\-']+$/;

function quoteDisplayName(name: string): string {
  if (UNQUOTED_NAME_ALLOWED.test(name)) return name;
  // Backslash-escape any embedded quotes, then wrap.
  return `"${name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Build the From header value. Use everywhere instead of reading
 * `env.EMAIL_FROM` directly so a future identity change (e.g.
 * dedicated `orders@aneira.co`) is a single-spot edit.
 */
export function buildFromHeader(): string | null {
  const addr = env.EMAIL_FROM?.trim();
  if (!addr) return null;
  const name = env.EMAIL_FROM_NAME?.trim();
  if (!name) return addr;
  return `${quoteDisplayName(name)} <${addr}>`;
}
