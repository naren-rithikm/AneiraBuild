import { logger } from '@/lib/logger';
import type { FEOption, FEProduct, FEVariant } from '@/lib/catalog-types';
import type { JewelleryPricing } from '@/lib/jewellery-price';

export type ShopifyMoney = {
  amount: string;
  currencyCode: string;
};

export type ShopifyImage = {
  url: string;
  altText: string | null;
};

export type ShopifyVariant = {
  id: string;
  title: string;
  availableForSale: boolean;
  price: ShopifyMoney;
  /** Original ("MRP") price when the variant is on sale — struck through on
   * the storefront. Null/absent when not discounted. */
  compareAtPrice?: ShopifyMoney | null;
  /** Optional — the list-path `ProductCardFragment` omits this. PDP path
   * uses `ProductFullFragment` which supplies per-option selections. */
  selectedOptions?: { name: string; value: string }[];
};

export type ShopifyOption = {
  id?: string;
  name: string;
  values: string[];
};

export type ShopifyCollectionRef = {
  handle: string;
  title: string;
};

export type ShopifyMetafield = {
  namespace: string;
  key: string;
  value: string;
  type: string;
};

export type StorefrontProduct = {
  id: string;
  handle: string;
  title: string;
  description: string;
  /** Rich HTML body from Shopify's product description editor. Optional —
   * only the PDP (ProductFullFragment) fetches it; cards omit it. */
  descriptionHtml?: string;
  /** Shopify product tags. Drives the bestseller badge (tag: `bestseller`)
   * and homepage signature feature (tag: `signature`). */
  tags?: string[];
  /** Shopify "Product type" (e.g. Ring, Chain, Necklace). PDP fragment + card
   * both supply it; drives the type-based collections. */
  productType?: string;
  /** Product-level availability — false when tracked + out of stock. */
  availableForSale?: boolean;
  /** Total available units across variants (null when not tracked). */
  totalInventory?: number | null;
  priceRange: {
    minVariantPrice: ShopifyMoney;
  };
  /** Product-level compare-at ("MRP") range. Used to strike the original
   * price on product cards (which don't carry per-variant data). */
  compareAtPriceRange?: {
    minVariantPrice: ShopifyMoney;
  } | null;
  images: { nodes: ShopifyImage[] };
  collections: { nodes: ShopifyCollectionRef[] };
  /**
   * Optional — the list-path `ProductCardFragment` omits variants for payload
   * reasons (grid only needs price + image). PDP path uses
   * `ProductFullFragment` which supplies them.
   */
  variants?: { nodes: ShopifyVariant[] };
  /**
   * Optional — same reason as `variants`. Card fragment omits metafields.
   */
  metafields?: Array<ShopifyMetafield | null>;
  /**
   * Optional — `ProductFullFragment` supplies the product-level option list
   * (e.g. Size, Metal, Karat). Card fragment omits it.
   */
  options?: ShopifyOption[];
  /**
   * Shopify's standard "Color" taxonomy metafield, resolved to the colour
   * metaobject's label + swatch hex. PDP-only.
   */
  colorPattern?: {
    references: {
      nodes: Array<{
        label?: { value: string } | null;
        swatch?: { value: string } | null;
      }>;
    };
  } | null;
  /** "Goes well with" — resolved product_reference list metafield (aneira ns). */
  goesWellWith?: { references: { nodes: StorefrontProduct[] } } | null;
  /** Same, custom namespace fallback. */
  goesWellWithCustom?: { references: { nodes: StorefrontProduct[] } } | null;
};

/**
 * SINGLE SOURCE OF TRUTH for the storefront-key ⇄ Shopify-handle mapping.
 *
 * The app, routes (`/shop/<key>`) and CMS use the internal keys on the left.
 * This store's actual Shopify collection handles are on the right. If you
 * rename a collection handle in Shopify, change it here only — nothing else
 * in the app needs to know the real handle.
 */
export const KEY_TO_SHOPIFY_HANDLE: Record<FEProduct['collectionKey'], string> = {
  'everyday-gold': 'everyday-gold',
  'bridal-gold': 'bridal-lightweight',
  'lab-diamond': 'lab-grown-diamonds',
  silver: '92-5-silver',
};

const COLLECTION_HANDLE_TO_KEY: Record<string, FEProduct['collectionKey']> =
  Object.fromEntries(
    (
      Object.entries(KEY_TO_SHOPIFY_HANDLE) as [FEProduct['collectionKey'], string][]
    ).map(([key, handle]) => [handle, key])
  ) as Record<string, FEProduct['collectionKey']>;

function resolveCollection(nodes: ShopifyCollectionRef[]): {
  collection: string;
  collectionKey: FEProduct['collectionKey'];
} {
  if (nodes.length === 0) {
    return { collection: 'Collection', collectionKey: 'everyday-gold' };
  }
  const primary = nodes[0];
  const key = COLLECTION_HANDLE_TO_KEY[primary.handle] ?? 'everyday-gold';
  return { collection: primary.title, collectionKey: key };
}

function resolveSizes(variants: ShopifyVariant[]): string[] | undefined {
  if (variants.length <= 1) return undefined;
  return variants.map((v) => v.title);
}

/**
 * Sizes in inches from a list-of-decimal metafield (or a comma/newline list).
 * Each value drives a PDP size-dropdown option shown as inches + mm.
 */
function parseSizeInchesList(
  metafields: Array<ShopifyMetafield | null>
): number[] | undefined {
  const node = metafields.find(
    (m): m is ShopifyMetafield =>
      m != null &&
      Boolean(m.value) &&
      ['size_in_inches', 'size_inches', 'length_in_inches'].includes(m.key)
  );
  if (!node) return undefined;
  const raw = node.value.trim();
  let arr: unknown[] = [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      /* fall through */
    }
  }
  if (arr.length === 0) arr = raw.split(/[,\n]/);
  const nums = arr
    .map((x) => Number(String(x).trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return nums.length > 0 ? nums : undefined;
}

/**
 * Selectable sizes from a `sizes` metafield, for products that don't carry
 * per-size Shopify variants. Accepts a list metafield (JSON array) OR a
 * comma/newline-separated single-line value like "17,19". Returns undefined
 * when unset, so the size dropdown only appears when sizes are provided.
 */
function parseSizesMetafield(
  metafields: Array<ShopifyMetafield | null>
): string[] | undefined {
  const node = metafields.find(
    (m): m is ShopifyMetafield =>
      m != null &&
      Boolean(m.value) &&
      ['sizes', 'size_options', 'available_sizes'].includes(m.key)
  );
  if (!node) return undefined;
  const raw = node.value.trim();
  let arr: string[] = [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed.map((x) => String(x));
    } catch {
      /* fall through to split */
    }
  }
  if (arr.length === 0) arr = raw.split(/[,\n]/);
  arr = arr.map((s) => s.trim()).filter(Boolean);
  return arr.length > 0 ? arr : undefined;
}

function parseSpecsMetafield(
  metafields: Array<ShopifyMetafield | null>,
  handle: string
): FEProduct['specs'] {
  const node = metafields.find(
    (m): m is ShopifyMetafield => m !== null && m.key === 'specs'
  );
  if (!node) return [];
  try {
    const parsed = JSON.parse(node.value);
    if (!Array.isArray(parsed)) {
      logger.warn(
        { handle, namespace: node.namespace, key: node.key },
        'adapter: specs metafield is not a JSON array — rendering empty specs'
      );
      return [];
    }
    return parsed.filter(
      (s): s is { label: string; value: string } =>
        s != null &&
        typeof s === 'object' &&
        typeof s.label === 'string' &&
        typeof s.value === 'string'
    );
  } catch (err) {
    logger.warn(
      { handle, namespace: node.namespace, key: node.key, err },
      'adapter: specs metafield is not valid JSON — rendering empty specs'
    );
    return [];
  }
}

// ── Jewellery pricing metafields ─────────────────────────────────────────
// The ProductFullFragment fetches the pricing metafields under BOTH the
// `aneira` and `custom` namespaces (operators put them in either). Read by
// key across the array, taking the first non-empty value, and unwrap
// "list of values" metafields, which arrive as a JSON-array string like
// `["per_gram"]`.
function mfRaw(
  metafields: Array<ShopifyMetafield | null>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    for (const node of metafields) {
      if (!node || node.key !== key || node.value == null) continue;
      let v = node.value.trim();
      if (v.startsWith('[')) {
        try {
          const arr = JSON.parse(v);
          if (Array.isArray(arr) && arr.length) v = String(arr[0]).trim();
        } catch {
          /* not JSON — use the raw string */
        }
      }
      if (v) return v;
    }
  }
  return undefined;
}

function mfNum(
  metafields: Array<ShopifyMetafield | null>,
  ...keys: string[]
): number | undefined {
  const raw = mfRaw(metafields, ...keys);
  if (raw == null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function parsePricingMetafields(
  metafields: Array<ShopifyMetafield | null>
): JewelleryPricing | undefined {
  const metalWeight = mfNum(
    metafields,
    'metal_weight_grams',
    'metal_weight',
    'weight',
    'gold_weight',
    'net_weight'
  );
  // Weight is required — without it there's no live price, so the PDP falls
  // back to the plain Shopify price.
  if (metalWeight == null || metalWeight <= 0) return undefined;
  const makingTypeRaw = mfRaw(metafields, 'making_type', 'making_charge_type');
  const makingType =
    makingTypeRaw && /gram|per[_-]?g|\/g|amount/i.test(makingTypeRaw)
      ? 'per_gram'
      : 'percent';
  return {
    metalType: mfRaw(metafields, 'metal_type', 'metal'),
    metalWeight,
    metalRate: mfNum(metafields, 'metal_rate'),
    goldDiscountPct: mfNum(
      metafields,
      'gold_discount',
      'gold_discount_pct',
      'metal_discount',
      'metal_discount_pct'
    ),
    makingType,
    makingValue: mfNum(metafields, 'making_value', 'making_charge'),
    makingDiscountPct: mfNum(metafields, 'making_discount_pct', 'making_discount'),
    // Flat total stone charge — whichever stone field the operator filled in.
    stoneCost: mfNum(
      metafields,
      'stone_cost',
      'stone_charge',
      'stone_value',
      'stone_rate'
    ),
    // Stone material (e.g. "diamond") — labels the stone line accordingly.
    stoneType: mfRaw(metafields, 'stone_type', 'stone'),
    // Stone weight in carats (diamonds) — shown next to the stone line.
    stoneWeight: mfNum(
      metafields,
      'stone_weight',
      'stone_weight_carats',
      'stone_carat',
      'diamond_carat',
      'carat'
    ),
  };
}

// Resolve a product's colour for display: prefer Shopify's standard "Color"
// taxonomy (label + swatch hex), else a plain-text custom.color metafield.
function parseColor(
  p: StorefrontProduct,
  metafields: Array<ShopifyMetafield | null>
): FEProduct['color'] {
  const ref = p.colorPattern?.references?.nodes?.[0];
  const label = ref?.label?.value?.trim();
  if (label) {
    let hex = ref?.swatch?.value?.trim();
    if (hex && hex.startsWith('[')) {
      try {
        const arr = JSON.parse(hex);
        if (Array.isArray(arr) && arr.length) hex = String(arr[0]).trim();
      } catch {
        /* keep raw */
      }
    }
    return { name: label, hex: hex && /^#?[0-9a-f]{3,8}$/i.test(hex) ? hex : undefined };
  }
  const text = mfRaw(metafields, 'color', 'colour', 'metal_color');
  return text ? { name: text } : undefined;
}

// Jewellery type (ring/chain/necklace…) from Shopify's Product type field,
// falling back to a jewellery_type / type / category metafield.
function parseJewelleryType(
  p: StorefrontProduct,
  metafields: Array<ShopifyMetafield | null>
): string | undefined {
  const t =
    p.productType?.trim() ||
    mfRaw(metafields, 'jewellery_type', 'jewelry_type', 'type', 'category');
  return t || undefined;
}

function mapVariants(variants: ShopifyVariant[]): FEVariant[] {
  return variants.map((v) => {
    const price = v.price ? Number(v.price.amount) : undefined;
    const compareAt = v.compareAtPrice ? Number(v.compareAtPrice.amount) : undefined;
    return {
      id: v.id,
      title: v.title,
      available: v.availableForSale,
      price,
      // Only surface a compare-at when it's actually higher than the selling
      // price — Shopify sometimes returns an equal value for non-sale items.
      compareAtPrice:
        compareAt != null && price != null && compareAt > price
          ? compareAt
          : undefined,
      selectedOptions: v.selectedOptions ?? [],
    };
  });
}

export function toFEProduct(p: StorefrontProduct): FEProduct {
  const { collection, collectionKey } = resolveCollection(p.collections.nodes);
  const variantNodes = p.variants?.nodes ?? [];
  const metafieldNodes = p.metafields ?? [];
  const variants = mapVariants(variantNodes);
  const defaultVariantId = variants[0]?.id ?? `stub:${p.handle}`;
  // Shopify gives every single-variant product a synthetic option named
  // "Title" with the single value "Default Title". It's not a real choice, so
  // drop it — otherwise the PDP renders a useless "Default Title" picker.
  const options: FEOption[] = (p.options ?? [])
    .filter(
      (o) =>
        !(
          o.name === 'Title' &&
          o.values.length === 1 &&
          o.values[0] === 'Default Title'
        )
    )
    .map((o) => ({ name: o.name, values: o.values }));
  const tags = (p.tags ?? []).map((t) => t.toLowerCase());
  const price = Number(p.priceRange.minVariantPrice.amount);
  // Product-level compare-at: prefer the per-variant value (accurate for the
  // default variant), fall back to the product compareAtPriceRange used on
  // cards. Only kept when strictly above the selling price.
  const variantCompareAt = variants[0]?.compareAtPrice;
  const rangeCompareAt = p.compareAtPriceRange
    ? Number(p.compareAtPriceRange.minVariantPrice.amount)
    : undefined;
  const compareAtRaw = variantCompareAt ?? rangeCompareAt;
  const compareAtPrice =
    compareAtRaw != null && compareAtRaw > price ? compareAtRaw : undefined;
  // Product ID shown on the PDP: prefer the operator's own `product_id`
  // metafield code (e.g. "A123"); fall back to the numeric Shopify product ID
  // parsed from the GID (gid://shopify/Product/123 → 123).
  const productCode = mfRaw(metafieldNodes, 'product_id', 'product_code');
  const productId = productCode ?? /\/Product\/(\d+)/.exec(p.id)?.[1];
  // Sizes in inches (list-of-decimal metafield) → PDP size dropdown.
  const sizeInches = parseSizeInchesList(metafieldNodes);
  return {
    id: p.handle,
    productId,
    name: p.title,
    collection,
    collectionKey,
    price,
    compareAtPrice,
    images: p.images.nodes.map((i) => i.url),
    description: p.description,
    descriptionHtml: p.descriptionHtml,
    specs: parseSpecsMetafield(metafieldNodes, p.handle),
    // Variant titles when multi-variant, else a `sizes` metafield (so single-
    // variant ornaments can still offer a size dropdown).
    sizes: resolveSizes(variantNodes) ?? parseSizesMetafield(metafieldNodes),
    variants,
    defaultVariantId,
    options,
    // A product is a "bestseller" when tagged `bestseller` in Shopify Admin.
    bestseller: tags.includes('bestseller'),
    rawMetafields: metafieldNodes,
    pricing: parsePricingMetafields(metafieldNodes),
    color: parseColor(p, metafieldNodes),
    jewelleryType: parseJewelleryType(p, metafieldNodes),
    diamondColor: mfRaw(metafieldNodes, 'diamond_color', 'diamond_colour'),
    diamondClarity: mfRaw(metafieldNodes, 'diamond_clarity'),
    availableForSale: p.availableForSale,
    quantityAvailable:
      typeof p.totalInventory === 'number' && p.totalInventory > 0
        ? p.totalInventory
        : undefined,
    tags,
    sizeInches,
    goesWellWith: resolveGoesWellWith(p),
  };
}

/**
 * Map the resolved "goes well with" product references to FEProducts. The
 * reference nodes carry no nested `goesWellWith` field, so the recursive
 * `toFEProduct` terminates immediately (no infinite loop). Prices are the raw
 * Shopify min — the PDP re-computes jewellery totals with live rates.
 */
function resolveGoesWellWith(p: StorefrontProduct): FEProduct[] | undefined {
  const nodes =
    p.goesWellWith?.references?.nodes ??
    p.goesWellWithCustom?.references?.nodes ??
    [];
  if (nodes.length === 0) return undefined;
  return nodes.map(toFEProduct);
}
