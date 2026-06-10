import 'server-only';
import sanitizeHtml from 'sanitize-html';

/**
 * Sanitize HTML fragments that come from the custom admin CMS (hero titles,
 * collection labels, journal excerpts, testimonial quotes). The allowlist is
 * intentionally narrow — we only need editorial italics and brand
 * `<span class="word">` markup. Anything else is stripped.
 *
 * Renders via `dangerouslySetInnerHTML` are unsafe unless run through this.
 */
export function cleanCmsHtml(html: string | null | undefined): string {
  if (!html) return '';
  return sanitizeHtml(html, {
    allowedTags: ['em', 'strong', 'br', 'span'],
    allowedAttributes: {
      span: ['class']
    },
    allowedClasses: {
      span: ['word']
    },
    disallowedTagsMode: 'discard',
    allowedSchemes: [],
    enforceHtmlBoundary: true
  });
}

const LT_RE = /</g;
// U+2028 LINE SEPARATOR — escaped form keeps this file ASCII so it never
// looks like a stray line terminator to TypeScript's regex tokeniser.
const U2028_RE = new RegExp(' ', 'g');
const U2029_RE = new RegExp(' ', 'g');

/**
 * JSON-LD payloads injected via `dangerouslySetInnerHTML` must escape the
 * `<` character so a product description containing `</script>` cannot break
 * out of the surrounding `<script type="application/ld+json">` tag.
 *
 * Also escapes U+2028 / U+2029 — valid in JSON but illegal in JavaScript
 * pre-ES2019, defensive against older parsers.
 */
export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(LT_RE, '\\u003c')
    .replace(U2028_RE, '\\u2028')
    .replace(U2029_RE, '\\u2029');
}
