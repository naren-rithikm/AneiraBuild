/**
 * Single source of truth for Shopify GID validation regexes used by the
 * cart, wishlist, and any other action that accepts GIDs as input.
 */

/** Generic GID — any Shopify resource type. */
export const ANY_GID_RE = /^gid:\/\/shopify\/[A-Za-z]+\/[A-Za-z0-9_-]+$/;

/** ProductVariant GID specifically — what cart and wishlist actually want. */
export const PRODUCT_VARIANT_GID_RE =
  /^gid:\/\/shopify\/ProductVariant\/[A-Za-z0-9_-]+$/;

/** CartLine GID — what cart line mutations want. */
export const CART_LINE_GID_RE = /^gid:\/\/shopify\/CartLine\/[A-Za-z0-9_-]+$/;
