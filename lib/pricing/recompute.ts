import 'server-only';
import { revalidateTag } from 'next/cache';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import {
  ShopifyAdminApiError,
  ShopifyAdminConfigError,
  isAdminApiConfigured,
  shopifyAdminFetch,
} from '@/lib/shopify/admin';
import { computePrice, type MetalRates } from '@/lib/pricing/compute';
import { readMetalRates } from '@/lib/pricing/metal-prices';
import {
  fetchAllVariantsForRecompute,
  type VariantForRecompute,
} from '@/lib/pricing/variant-metafields';

/**
 * Dynamic-pricing recompute. Reads current metal rates, walks every
 * Shopify variant, computes a new price per the locked formula, and
 * writes the diff back via the Admin API `productVariantsBulkUpdate`
 * mutation in batches.
 *
 * Safety properties (advisor-enforced):
 *   - A variant with missing/invalid metafields keeps its CURRENT
 *     Shopify price. Recompute never writes 0 / NaN / partial.
 *   - A variant whose computed price equals (within ₹1) the current
 *     price is also skipped — avoids unnecessary writes and the
 *     `products/update` webhook storm that would follow.
 *   - Each run records `products_total / updated / skipped / failed`
 *     into `pricing_recompute_runs`. Failures captured per-variant so
 *     a single bad row doesn't abort the whole job.
 *   - After updates land, `revalidateTag('product-<handle>')` runs for
 *     each affected product so ISR-cached PDPs reflect the new price
 *     immediately (don't rely on the products/update webhook race).
 */

export interface RecomputePlanRow {
  variantId: string;
  productId: string;
  productHandle: string;
  productTitle: string;
  variantTitle: string;
  currentPriceInr: number;
  newPriceInr: number | null;
  delta: number | null;
  decision: 'update' | 'skip_unchanged' | 'skip_missing' | 'skip_rate';
  skipReason?: string;
}

export interface RecomputePlan {
  rates: MetalRates;
  rows: RecomputePlanRow[];
  totals: {
    total: number;
    toUpdate: number;
    skippedUnchanged: number;
    skippedMissing: number;
    skippedRate: number;
  };
}

export interface RecomputeRunResult {
  runId: number | null;
  status: 'completed' | 'failed';
  productsTotal: number;
  productsUpdated: number;
  productsSkipped: number;
  productsFailed: number;
  errors: Array<{ variantId: string; message: string }>;
  unchangedThresholdInr: number;
}

const UNCHANGED_THRESHOLD_INR = 1; // |new - old| ≤ ₹1 → skip write
const BATCH_SIZE = 100; // Shopify productVariantsBulkUpdate cap
// Vercel serverless functions default to 60s. We bail out at 45s so the
// closeRun() call below still has 15s to write the failure row to
// Supabase — otherwise a hard timeout leaves status='running' forever.
// Partial-run safety: an aborted recompute can be re-run; the
// ±₹1 unchanged-skip threshold means any variants whose price already
// matches the target value are skipped on the second pass, so the
// run converges rather than re-writing.
const RECOMPUTE_DEADLINE_MS = 45_000;

/**
 * Compute the diff WITHOUT writing. Powers the admin dry-run preview:
 * "Will update 87 / 100 products. 8 skipped (missing metafields), 5
 * skipped (price unchanged). Largest change: +₹4,200 on Lotus Pendant."
 */
export async function buildRecomputePlan(): Promise<RecomputePlan> {
  if (!isAdminApiConfigured()) {
    throw new ShopifyAdminConfigError(
      'Shopify Admin API not configured — set SHOPIFY_ADMIN_API_TOKEN.'
    );
  }
  const rates = await readMetalRates();
  const variants = await fetchAllVariantsForRecompute();
  const rows: RecomputePlanRow[] = [];
  let toUpdate = 0;
  let unchanged = 0;
  let missing = 0;
  let rateNotSet = 0;

  for (const v of variants) {
    const row = planRow(v, rates);
    rows.push(row);
    if (row.decision === 'update') toUpdate += 1;
    else if (row.decision === 'skip_unchanged') unchanged += 1;
    else if (row.decision === 'skip_missing') missing += 1;
    else rateNotSet += 1;
  }

  return {
    rates,
    rows,
    totals: {
      total: variants.length,
      toUpdate,
      skippedUnchanged: unchanged,
      skippedMissing: missing,
      skippedRate: rateNotSet,
    },
  };
}

export function planRow(v: VariantForRecompute, rates: MetalRates): RecomputePlanRow {
  const base = {
    variantId: v.variantId,
    productId: v.productId,
    productHandle: v.productHandle,
    productTitle: v.productTitle,
    variantTitle: v.variantTitle,
    currentPriceInr: v.currentPriceInr,
  };
  const result = computePrice(v.pricingInputs, rates);
  if (!result.ok) {
    const isRate = result.skipReason === 'rate_not_set';
    return {
      ...base,
      newPriceInr: null,
      delta: null,
      decision: isRate ? 'skip_rate' : 'skip_missing',
      skipReason: result.skipReason,
    };
  }
  const newPrice = result.breakdown.finalPriceInr;
  const delta = newPrice - v.currentPriceInr;
  if (Math.abs(delta) <= UNCHANGED_THRESHOLD_INR) {
    return {
      ...base,
      newPriceInr: newPrice,
      delta,
      decision: 'skip_unchanged',
    };
  }
  return {
    ...base,
    newPriceInr: newPrice,
    delta,
    decision: 'update',
  };
}

const VARIANTS_BULK_UPDATE_MUTATION = /* GraphQL */ `
  mutation AneiraVariantsBulkUpdate(
    $productId: ID!
    $variants: [ProductVariantsBulkInput!]!
  ) {
    productVariantsBulkUpdate(productId: $productId, variants: $variants) {
      userErrors { field message }
    }
  }
`;

interface BulkUpdateResponse {
  productVariantsBulkUpdate: {
    userErrors: Array<{ field?: string[]; message: string }>;
  };
}

/**
 * Run the recompute end-to-end: plan, write, revalidate, record.
 * Returns a run result the admin UI displays.
 */
export async function executeRecompute(
  initiatedBy: string | null
): Promise<RecomputeRunResult> {
  const startMs = Date.now();
  const plan = await buildRecomputePlan();
  const runId = await openRun(plan.rates, initiatedBy);
  const errors: Array<{ variantId: string; message: string }> = [];
  let updated = 0;
  let failed = 0;
  let timedOut = false;

  // Group updates by productId — productVariantsBulkUpdate takes a
  // single productId and the variants belonging to it.
  const byProduct = new Map<
    string,
    Array<{ variantId: string; productHandle: string; newPriceInr: number }>
  >();
  for (const row of plan.rows) {
    if (row.decision !== 'update' || row.newPriceInr === null) continue;
    const arr = byProduct.get(row.productId) ?? [];
    arr.push({
      variantId: row.variantId,
      productHandle: row.productHandle,
      newPriceInr: row.newPriceInr,
    });
    byProduct.set(row.productId, arr);
  }

  const changedHandles = new Set<string>();

  productLoop: for (const [productId, items] of byProduct.entries()) {
    // BATCH_SIZE applies to per-product variant count. Most jewellery
    // products have 1-3 variants; this loop almost always runs once.
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      if (Date.now() - startMs > RECOMPUTE_DEADLINE_MS) {
        timedOut = true;
        logger.warn(
          { elapsedMs: Date.now() - startMs, runId },
          'recompute: deadline exceeded, aborting remaining batches'
        );
        // Count the not-yet-attempted variants in the current chunk + all
        // remaining items in this product + everything in later products.
        const remainingHere = items.slice(i);
        for (const c of remainingHere) {
          errors.push({ variantId: c.variantId, message: 'aborted: deadline' });
          failed += 1;
        }
        // Add the rest of byProduct that hasn't been visited yet.
        let seenCurrent = false;
        for (const [pid, rest] of byProduct.entries()) {
          if (pid === productId) {
            seenCurrent = true;
            continue;
          }
          if (!seenCurrent) continue;
          for (const c of rest) {
            errors.push({ variantId: c.variantId, message: 'aborted: deadline' });
            failed += 1;
          }
        }
        break productLoop;
      }
      const chunk = items.slice(i, i + BATCH_SIZE);
      try {
        const res = await shopifyAdminFetch<BulkUpdateResponse>(
          VARIANTS_BULK_UPDATE_MUTATION,
          {
            productId,
            variants: chunk.map((c) => ({
              id: c.variantId,
              // Shopify expects a money decimal string in shop currency.
              price: c.newPriceInr.toFixed(2),
            })),
          }
        );
        const userErrors = res.data?.productVariantsBulkUpdate.userErrors ?? [];
        if (userErrors.length > 0) {
          for (const ue of userErrors) {
            errors.push({
              variantId: chunk.map((c) => c.variantId).join(','),
              message: ue.message,
            });
            failed += 1;
          }
        } else {
          updated += chunk.length;
          for (const c of chunk) changedHandles.add(c.productHandle);
        }
      } catch (err) {
        const msg =
          err instanceof ShopifyAdminApiError
            ? `Admin API ${err.status}: ${err.message}`
            : err instanceof Error
              ? err.message
              : String(err);
        logger.warn({ err: msg, productId }, 'recompute: batch failed');
        for (const c of chunk) {
          errors.push({ variantId: c.variantId, message: msg });
        }
        failed += chunk.length;
      }
    }
  }

  // Invalidate ISR cache for every product whose variants were updated.
  // Explicit, not relying on the products/update webhook race — the
  // webhook will still fire, but our dedupe layer will skip duplicates.
  for (const handle of changedHandles) {
    try {
      revalidateTag(`product-${handle}`);
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err), handle },
        'recompute: revalidateTag failed (non-fatal)'
      );
    }
  }
  // Catalog list pages.
  try {
    revalidateTag('shop');
  } catch {
    /* non-fatal */
  }

  const skipped =
    plan.totals.skippedUnchanged + plan.totals.skippedMissing + plan.totals.skippedRate;
  // Status policy:
  //   - timedOut → 'failed' (operator must rerun; remaining variants
  //     kept their current Shopify price thanks to the per-batch error
  //     path that never wrote them)
  //   - failed > 0 && updated == 0 → 'failed' (no progress at all)
  //   - otherwise 'completed' (partial successes still count as completed
  //     so the run row reflects reality; per-variant errors are in the
  //     errors[] field for the operator to see).
  const status: 'completed' | 'failed' =
    timedOut || (failed > 0 && updated === 0) ? 'failed' : 'completed';

  await closeRun(runId, {
    status,
    productsTotal: plan.totals.total,
    productsUpdated: updated,
    productsSkipped: skipped,
    productsFailed: failed,
    errors,
  });

  return {
    runId,
    status,
    productsTotal: plan.totals.total,
    productsUpdated: updated,
    productsSkipped: skipped,
    productsFailed: failed,
    errors,
    unchangedThresholdInr: UNCHANGED_THRESHOLD_INR,
  };
}

// ── run history table ──────────────────────────────────────────────

async function openRun(rates: MetalRates, initiatedBy: string | null): Promise<number | null> {
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('pricing_recompute_runs')
      .insert({ rates, initiated_by: initiatedBy, status: 'running' })
      .select('id')
      .single();
    if (error) {
      logger.warn({ err: error.message }, 'recompute: openRun failed (non-fatal)');
      return null;
    }
    return data?.id ?? null;
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'recompute: openRun threw (non-fatal)'
    );
    return null;
  }
}

async function closeRun(
  runId: number | null,
  payload: {
    status: 'completed' | 'failed';
    productsTotal: number;
    productsUpdated: number;
    productsSkipped: number;
    productsFailed: number;
    errors: Array<{ variantId: string; message: string }>;
  }
): Promise<void> {
  if (runId === null) return;
  try {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('pricing_recompute_runs')
      .update({
        finished_at: new Date().toISOString(),
        status: payload.status,
        products_total: payload.productsTotal,
        products_updated: payload.productsUpdated,
        products_skipped: payload.productsSkipped,
        products_failed: payload.productsFailed,
        errors: payload.errors.length > 0 ? payload.errors : null,
      })
      .eq('id', runId);
    if (error) {
      logger.warn({ err: error.message, runId }, 'recompute: closeRun failed (non-fatal)');
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err), runId },
      'recompute: closeRun threw (non-fatal)'
    );
  }
}

