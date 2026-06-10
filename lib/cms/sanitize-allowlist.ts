/**
 * Shared sanitize-html allowlist. Single source of truth for what HTML
 * the admin CMS may emit. Both `sanitize.ts` (server, runtime-strict) and
 * `sanitize-preview.ts` (client, admin-preview only) consume this so the
 * two paths cannot drift.
 */

export const CMS_SANITIZE_OPTIONS = {
  allowedTags: ['em', 'strong', 'br', 'span'] as string[],
  allowedAttributes: {
    span: ['class'],
  } as Record<string, string[]>,
  allowedClasses: {
    span: ['word'],
  } as Record<string, string[]>,
  disallowedTagsMode: 'discard' as const,
  allowedSchemes: [] as string[],
  enforceHtmlBoundary: true as const,
};
