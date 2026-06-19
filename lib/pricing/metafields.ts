/**
 * Pure metafield → ProductPricingInputs extraction. No IO, no async.
 * Called by the PDP route handler to translate raw Shopify metafield
 * values into the typed inputs `computeBreakup` consumes.
 *
 * All eight metafields live under namespace `aneira`. Required:
 *   metal_type, metal_weight_grams, making_type, making_value
 * Optional (only render the breakup stone / discount lines when set):
 *   making_discount_pct, stone_rate_carat, stone_carat, stone_count
 *
 * Returns inputs with `metalType: null` etc. when fields are missing —
 * `computeBreakup` then returns the appropriate skipReason. We do NOT
 * throw here.
 */

import type { ProductPricingInputs } from '@/lib/pricing/breakup';

interface RawMetafield {
  namespace: string;
  key: string;
  value: string;
}

export const PRICING_METAFIELD_KEYS = {
  metalType: 'metal_type',
  metalWeightGrams: 'metal_weight_grams',
  makingType: 'making_type',
  makingValue: 'making_value',
  makingDiscountPct: 'making_discount_pct',
  stoneRatePerUnit: 'stone_rate_carat',
  stoneWeight: 'stone_carat',
  stoneCount: 'stone_count',
} as const;

const NS = 'aneira';

function findValue(
  mfs: ReadonlyArray<RawMetafield | null>,
  key: string
): string | null {
  for (const m of mfs) {
    if (m && m.namespace === NS && m.key === key) {
      return m.value;
    }
  }
  return null;
}

function parseNumber(s: string | null): number | null {
  if (s === null || s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseString(s: string | null): string | null {
  if (s === null) return null;
  const trimmed = s.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function extractPricingInputs(
  mfs: ReadonlyArray<RawMetafield | null>
): ProductPricingInputs {
  return {
    metalType: parseString(findValue(mfs, PRICING_METAFIELD_KEYS.metalType)),
    metalWeightGrams: parseNumber(
      findValue(mfs, PRICING_METAFIELD_KEYS.metalWeightGrams)
    ),
    makingType: parseString(findValue(mfs, PRICING_METAFIELD_KEYS.makingType)),
    makingValue: parseNumber(findValue(mfs, PRICING_METAFIELD_KEYS.makingValue)),
    makingDiscountPct: parseNumber(
      findValue(mfs, PRICING_METAFIELD_KEYS.makingDiscountPct)
    ),
    stoneRatePerUnit: parseNumber(
      findValue(mfs, PRICING_METAFIELD_KEYS.stoneRatePerUnit)
    ),
    stoneWeight: parseNumber(findValue(mfs, PRICING_METAFIELD_KEYS.stoneWeight)),
    stoneCount: parseNumber(findValue(mfs, PRICING_METAFIELD_KEYS.stoneCount)),
  };
}
