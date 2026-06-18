import 'server-only';
import { shopifyAdminFetch, type AdminGraphqlResponse } from '@/lib/shopify/admin';
import type { ProductPricingInputs } from '@/lib/pricing/compute';

/**
 * Variant-level metafields that drive pricing. Namespace = "aneira".
 *
 *   metal_type            single_line_text_field   "gold_22k" | "silver_925" | ...
 *   metal_weight_grams    number_decimal            e.g. "12.50"
 *   diamond_carats        number_decimal            e.g. "0.30"  (optional)
 *   making_charges_inr    number_integer            e.g. "15000"
 *
 * Variant-level (not product-level) because a 16-inch chain and a
 * 22-inch chain of the same product carry different weights / making.
 */

export const PRICING_METAFIELD_NAMESPACE = 'aneira';

export const PRICING_METAFIELD_KEYS = {
  metalType: 'metal_type',
  metalWeightGrams: 'metal_weight_grams',
  diamondCarats: 'diamond_carats',
  makingChargesInr: 'making_charges_inr',
} as const;

export interface VariantForRecompute {
  variantId: string; // gid://shopify/ProductVariant/123
  variantTitle: string;
  productId: string;
  productHandle: string;
  productTitle: string;
  currentPriceInr: number; // parsed from variant.price
  pricingInputs: ProductPricingInputs;
}

interface RawMetafield {
  namespace: string;
  key: string;
  value: string;
}

interface RawVariantNode {
  id: string;
  title: string;
  price: string;
  product: {
    id: string;
    handle: string;
    title: string;
  };
  metalType: RawMetafield | null;
  weight: RawMetafield | null;
  carats: RawMetafield | null;
  making: RawMetafield | null;
}

interface ProductVariantsResponse {
  productVariants: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: RawVariantNode[];
  };
}

const FETCH_VARIANTS_QUERY = /* GraphQL */ `
  query AneiraFetchVariantsForRecompute($cursor: String) {
    productVariants(first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        title
        price
        product { id handle title }
        metalType: metafield(namespace: "aneira", key: "metal_type") {
          namespace key value
        }
        weight: metafield(namespace: "aneira", key: "metal_weight_grams") {
          namespace key value
        }
        carats: metafield(namespace: "aneira", key: "diamond_carats") {
          namespace key value
        }
        making: metafield(namespace: "aneira", key: "making_charges_inr") {
          namespace key value
        }
      }
    }
  }
`;

function parseNumberOrNull(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function parsePriceInr(v: string): number {
  // Shopify returns price as a decimal string in the shop's currency.
  // We assume INR; the value comes back like "12345.00".
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export function rawToVariantForRecompute(raw: RawVariantNode): VariantForRecompute {
  const metalRaw = raw.metalType?.value?.trim() ?? null;
  return {
    variantId: raw.id,
    variantTitle: raw.title,
    productId: raw.product.id,
    productHandle: raw.product.handle,
    productTitle: raw.product.title,
    currentPriceInr: parsePriceInr(raw.price),
    pricingInputs: {
      // Pass the raw string through — the formula's isMetalType() check
      // is the single source of truth for what's a valid metal name. A
      // typo like "Gold-22k" surfaces as `invalid_metal_type` in the
      // recompute report so the operator knows which product to fix.
      metalType: metalRaw === '' ? null : metalRaw,
      metalWeightGrams: parseNumberOrNull(raw.weight?.value),
      diamondCarats: parseNumberOrNull(raw.carats?.value),
      makingChargesInr: parseNumberOrNull(raw.making?.value),
    },
  };
}

/**
 * Walk every product variant in the store. Returns a complete list —
 * recompute runs against ALL variants since metal rates move every
 * product. For shops larger than ~1000 variants, this could overflow
 * the Admin REST throttle; revisit with `bulkOperationRunMutation`
 * (async submit + poll) when we cross that line.
 */
export async function fetchAllVariantsForRecompute(): Promise<VariantForRecompute[]> {
  const all: VariantForRecompute[] = [];
  let cursor: string | null = null;
  let safetyPages = 0;

  while (safetyPages < 50) {
    safetyPages += 1;
    const res: AdminGraphqlResponse<ProductVariantsResponse> =
      await shopifyAdminFetch<ProductVariantsResponse>(FETCH_VARIANTS_QUERY, {
        cursor,
      });
    const page = res.data?.productVariants;
    if (!page) break;
    for (const node of page.nodes) {
      all.push(rawToVariantForRecompute(node));
    }
    if (!page.pageInfo.hasNextPage) break;
    cursor = page.pageInfo.endCursor;
    if (!cursor) break;
  }

  return all;
}
