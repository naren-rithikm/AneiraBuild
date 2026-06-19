import 'server-only';
import { storefrontRequest } from '@/lib/shopify/client';
import { logger } from '@/lib/logger';
import type { MetalRates } from '@/lib/pricing/breakup';

/**
 * Reads the `current-rates` entry of the `metal_rates` Shopify metaobject
 * via the Storefront API. The operator edits this entry every morning in
 * Shopify Admin → Content → Metaobjects → metal_rates → current-rates.
 *
 * The metaobject definition + every field MUST have Storefront API access
 * enabled — without that toggle, the Storefront query returns `null`
 * fields silently. Verify on the Shopify-admin side once when
 * provisioning, then forget about it.
 *
 * Returns `null` when:
 *   - the entry doesn't exist (operator hasn't created `current-rates`)
 *   - the Storefront fetch errors
 *   - mandatory fields are absent
 *
 * Callers (PDP page) interpret null as "show the price line without a
 * breakup" — same skip-and-keep contract as `computeBreakup`.
 */

const METAL_RATES_HANDLE = 'current-rates';
const METAL_RATES_TYPE = 'metal_rates';

const METAL_RATES_QUERY = /* GraphQL */ `
  query AneiraMetalRates {
    metaobject(handle: { type: "${METAL_RATES_TYPE}", handle: "${METAL_RATES_HANDLE}" }) {
      id
      handle
      type
      fields {
        key
        value
        type
      }
    }
  }
`;

interface RawField {
  key: string;
  value: string | null;
  type: string;
}

interface MetaobjectResponse {
  metaobject: {
    id: string;
    handle: string;
    type: string;
    fields: RawField[];
  } | null;
}

function parseDecimal(v: string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export async function fetchMetalRates(): Promise<MetalRates | null> {
  try {
    const res = await storefrontRequest<MetaobjectResponse>(METAL_RATES_QUERY);
    const obj = res.data?.metaobject;
    if (!obj) {
      logger.warn(
        { handle: METAL_RATES_HANDLE, type: METAL_RATES_TYPE },
        'metal-rates: metaobject entry not found — operator needs to create it'
      );
      return null;
    }
    const byKey: Record<string, string | null> = {};
    for (const f of obj.fields) byKey[f.key] = f.value;
    const rates: MetalRates = {
      gold_22k: parseDecimal(byKey['gold_22k_rate']),
      gold_18k: parseDecimal(byKey['gold_18k_rate']),
      gold_14k: parseDecimal(byKey['gold_14k_rate']),
      silver_925: parseDecimal(byKey['silver_925_rate']),
      platinum: parseDecimal(byKey['platinum_rate']),
      rose_gold: parseDecimal(byKey['rose_gold_rate']),
      gst_pct: parseDecimal(byKey['gst_pct']) || 3,
    };
    return rates;
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.message : String(err) },
      'metal-rates: Storefront fetch failed'
    );
    return null;
  }
}
