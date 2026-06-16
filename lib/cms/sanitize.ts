import 'server-only';
import sanitizeHtml from 'sanitize-html';
import { CMS_SANITIZE_OPTIONS } from './sanitize-allowlist';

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
  return sanitizeHtml(html, CMS_SANITIZE_OPTIONS);
}

/**
 * Sanitize a Shopify product description body. Shopify's rich-text editor
 * emits common formatting — paragraphs, lists, line breaks, emphasis, links,
 * headings — so the allowlist here is broader than the CMS one but still
 * strips scripts, styles, iframes and event handlers. Use for any Shopify
 * `descriptionHtml` rendered via `dangerouslySetInnerHTML`.
 */
const PRODUCT_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'span', 'strong', 'b', 'em', 'i', 'u',
    'ul', 'ol', 'li', 'a', 'h2', 'h3', 'h4', 'h5', 'blockquote', 'hr',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
  },
};

export function cleanProductHtml(html: string | null | undefined): string {
  if (!html) return '';
  return sanitizeHtml(html, PRODUCT_SANITIZE_OPTIONS);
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
