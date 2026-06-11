import sanitizeHtml from 'sanitize-html';
import { CMS_SANITIZE_OPTIONS } from './sanitize-allowlist';

/**
 * Client-safe twin of `cleanCmsHtml` used only by admin previews.
 *
 * `lib/cms/sanitize.ts` is `'server-only'` — that's the contract for any
 * runtime path that renders untrusted HTML to real users. This file is the
 * preview-only escape hatch: admins are previewing their own input, so we
 * accept the ~50KB sanitize-html client cost in exchange for a faithful
 * what-you-see-is-what-you-get preview.
 *
 * IMPORTANT: do NOT import this in any storefront component. It MUST only
 * be used inside `components/admin/**`.
 */
export function cleanCmsHtmlPreview(html: string | null | undefined): string {
  if (!html) return '';
  return sanitizeHtml(html, CMS_SANITIZE_OPTIONS);
}
