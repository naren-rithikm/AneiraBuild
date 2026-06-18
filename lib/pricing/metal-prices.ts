import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { METAL_TYPES, type MetalRates } from '@/lib/pricing/compute';

/**
 * Persistence layer for the seven metal rates. The admin pricing page
 * reads + writes through these helpers; the recompute job reads only.
 *
 * The metal_prices table is seeded with seven rows (one per metal type)
 * at migration time. Reads always return a complete `MetalRates` object
 * — if a row is missing or its rate is zero, the rate appears as 0 and
 * the formula skips products that depend on it.
 */

const ALL_METAL_KEYS = [
  ...METAL_TYPES,
  'lab_diamond_per_carat',
] as const;

export type MetalKey = (typeof ALL_METAL_KEYS)[number];

export function isMetalKey(value: unknown): value is MetalKey {
  return (
    typeof value === 'string' &&
    (ALL_METAL_KEYS as readonly string[]).includes(value)
  );
}

export interface MetalRateRow {
  metalType: MetalKey;
  rateInr: number;
  updatedAt: string; // ISO
  updatedBy: string | null;
}

function emptyRates(): MetalRates {
  return {
    gold_22k: 0,
    gold_18k: 0,
    gold_14k: 0,
    silver_925: 0,
    rose_gold: 0,
    platinum: 0,
    lab_diamond_per_carat: 0,
  };
}

/**
 * Fetch all seven current rates as a complete object. Missing rows or
 * Supabase failures degrade to zeros — the recompute job interprets a
 * zero rate as "not yet set" and skips affected products rather than
 * pricing them at zero.
 */
export async function readMetalRates(): Promise<MetalRates> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('metal_prices')
    .select('metal_type, rate_inr');

  if (error) {
    logger.error({ err: error.message }, 'metal-prices: read failed, returning zeros');
    return emptyRates();
  }

  const rates = emptyRates();
  for (const row of data ?? []) {
    const key = row.metal_type as string;
    const value = Number(row.rate_inr);
    if (isMetalKey(key) && Number.isFinite(value) && value >= 0) {
      rates[key] = value;
    }
  }
  return rates;
}

/**
 * Read each rate with its row metadata (updated_at, updated_by). Used
 * by the admin pricing page to render "Last updated by admin at HH:MM"
 * next to each input.
 */
export async function readMetalRatesWithMeta(): Promise<MetalRateRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('metal_prices')
    .select('metal_type, rate_inr, updated_at, updated_by')
    .order('metal_type');

  if (error) {
    logger.error({ err: error.message }, 'metal-prices: meta read failed');
    return [];
  }

  return (data ?? [])
    .filter((row): row is { metal_type: MetalKey; rate_inr: number; updated_at: string; updated_by: string | null } =>
      isMetalKey(row.metal_type)
    )
    .map((row) => ({
      metalType: row.metal_type,
      rateInr: Number(row.rate_inr),
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    }));
}

/**
 * Persist all seven rates. Idempotent on the (metal_type) primary key.
 * Caller is responsible for input validation; this layer trusts what
 * it gets.
 */
export async function writeMetalRates(
  rates: MetalRates,
  updatedBy: string | null
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = getSupabase();
  const now = new Date().toISOString();
  const rows = (ALL_METAL_KEYS as readonly MetalKey[]).map((k) => ({
    metal_type: k,
    rate_inr: rates[k],
    updated_at: now,
    updated_by: updatedBy,
  }));

  const { error } = await supabase
    .from('metal_prices')
    .upsert(rows, { onConflict: 'metal_type' });

  if (error) {
    logger.error({ err: error.message }, 'metal-prices: write failed');
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
