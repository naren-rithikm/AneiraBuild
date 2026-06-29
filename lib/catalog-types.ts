import type { JewelleryPricing } from '@/lib/jewellery-price';

export type Spec = { label: string; value: string };

export type FEOption = {
  /** Option name, e.g. "Size", "Metal", "Karat". */
  name: string;
  /** Allowed values for this option, in display order. */
  values: string[];
};

export type FEVariant = {
  /** Shopify GID (gid://shopify/ProductVariant/...). In static-fallback
   * mode this is a synthetic `stub:` GID — cart actions will reject it,
   * which is correct: no real cart can be created against fake variants. */
  id: string;
  title: string;
  available: boolean;
  /** Price in rupees. Falls back to product.price when variants share price. */
  price?: number;
  /** Original ("MRP") price when on sale, in rupees. Struck through on the
   * PDP. Only set when strictly greater than `price`. */
  compareAtPrice?: number;
  /** Per-option selected values that uniquely identify this variant.
   * For single-option products this has one entry. Optional so static-seed
   * variants (which don't carry option metadata) keep type-checking. */
  selectedOptions?: { name: string; value: string }[];
};

export type FEProduct = {
  /** Product handle — the storefront identifier (used in /product/<id>). */
  id: string;
  /** Numeric Shopify product ID (from the product GID). Shown on the PDP. */
  productId?: string;
  name: string;
  collection: string;
  collectionKey: 'everyday-gold' | 'bridal-gold' | 'lab-diamond' | 'silver';
  price: number;
  /** Original ("MRP") price when on sale, in rupees. Drives the struck-through
   * price + discount badge on cards and the PDP. Only set when above `price`. */
  compareAtPrice?: number;
  images: string[];
  description: string;
  /** Rich HTML description from Shopify (sanitized before render). Optional —
   * populated on the PDP; product cards only carry plain `description`. */
  descriptionHtml?: string;
  specs: Spec[];
  sizes?: string[];
  related?: string[];
  /** True when the product is tagged `bestseller` in Shopify — drives the
   * bestseller badge shown on product cards and the product page. */
  bestseller?: boolean;
  /** All purchasable variants. At minimum a single default variant. */
  variants: FEVariant[];
  /** Default variantId — the one to add to cart when the user hasn't
   * picked a specific option. Always the first variant. */
  defaultVariantId: string;
  /** Product-level option list. Mirrors Shopify `options[]`. Optional —
   * stub/single-option products omit this and PDP falls back to the
   * legacy `sizes` picker. */
  options?: FEOption[];
  /** Raw Shopify metafield list (namespace + key + value). Carried through
   * so callers can read product-specific data — most notably the
   * price-breakup inputs — without a second Storefront round-trip. Null
   * when the catalog adapter is in static-seed mode. */
  rawMetafields?: Array<{ namespace: string; key: string; value: string } | null>;
  /** Live jewellery pricing inputs parsed from the product's metafields
   * (metal weight, making charge, stone carat …). Undefined when the product
   * has no weight metafield — PDP then shows the plain Shopify price. */
  pricing?: JewelleryPricing;
  /** Product colour, if set in Shopify (standard Color taxonomy or a
   * custom.color text metafield). `hex` is the swatch when available. */
  color?: { name: string; hex?: string };
  /** Jewellery type — ring, chain, necklace, … From Shopify's Product type
   * field, or a `jewellery_type`/`type` metafield. Drives the type-based
   * collections on /shop and is shown on the product page. */
  jewelleryType?: string;
  /** Diamond grading, shown on the PDP only when set (below weight/size). */
  diamondColor?: string;
  diamondClarity?: string;
  /** Product-level availability. false ⇒ tracked + out of stock (Shopify
   * "stop selling" at 0) — the product is hidden from the storefront. */
  availableForSale?: boolean;
  /** Total available units across variants (Shopify totalInventory). Shown on
   * the PDP as the live stock count when > 0; reduces as Shopify decrements on
   * each sale. 0/undefined ⇒ no count shown (untracked or sold out). */
  quantityAvailable?: number;
  /** Lowercased Shopify tags (signature, bestseller, trending …). Drives the
   * tag filter chips on /shop. */
  tags?: string[];
  /** Sizes in inches (list-of-decimal metafield). Rendered as a PDP size
   * dropdown, each shown as inches + mm. Omitted when unset. */
  sizeInches?: number[];
  /** Operator-curated "goes well with" pieces, from the product_reference
   * metafield. Rendered as mini cards under the gallery on the PDP. */
  goesWellWith?: FEProduct[];
};
