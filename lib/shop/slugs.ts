/**
 * Pure slug helpers for shop filter URLs. NO server-only imports — this
 * module is reachable from both the client (ShopView) and server
 * (catalog-adapter, route handlers). Lives in lib/shop/ alongside the
 * pure filter helper for the same reason.
 */

/** URL slug for a jewellery type, e.g. "Ring" → "ring", "Nose Pin" → "nose-pin". */
export function jewelleryTypeSlug(type: string): string {
  return type.trim().toLowerCase().replace(/\s+/g, '-');
}

/** Display label for a type chip, pluralised: "ring" → "Rings". */
export function jewelleryTypeLabel(type: string): string {
  const t = type.trim();
  const cap = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  return /s$/i.test(cap) ? cap : `${cap}s`;
}

/** Title-case a tag for display: "best seller" → "Best Seller". */
export function tagLabel(tag: string): string {
  return tag
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** URL-safe slug for a tag: "Best Seller" → "best-seller". Same shape Next
 *  expects for an `[filter]` segment — no spaces, no underscores, no caps. */
export function tagSlug(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}
