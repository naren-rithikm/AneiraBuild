'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { getClientIp } from '@/lib/client-ip';
import { requireAdmin } from '@/lib/cms/rbac';
import { logAdminAction } from '@/lib/cms/audit';
import { rateLimiter } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import {
  readMetalRates,
  readMetalRatesWithMeta,
  writeMetalRates,
  type MetalRateRow,
} from '@/lib/pricing/metal-prices';
import {
  buildRecomputePlan,
  executeRecompute,
  type RecomputePlan,
  type RecomputeRunResult,
} from '@/lib/pricing/recompute';
import { isAdminApiConfigured, ShopifyAdminConfigError } from '@/lib/shopify/admin';
import { updateCms } from '@/lib/cms/store';

/**
 * Server actions for the admin pricing page (/admin/metal-prices).
 *
 *   readMetalRatesForAdmin     — page-load read.
 *   saveMetalRatesAction       — write the seven rates.
 *   previewRecomputeAction     — DRY RUN: returns the diff plan.
 *   executeRecomputeAction     — writes the new prices to Shopify.
 *
 * Recompute is OWNER-GATED, not editor-gated: a typo in the rate
 * field rewrites every product's price. The blast radius matches
 * audit-log viewing and history-restore, which are also owner-only.
 *
 * All four actions are rate-limited per-IP (memory fallback during
 * Upstash outages — pricing operations should keep working during
 * a transient REST blip).
 */

// One save per 5 seconds — protects against accidental double-click +
// accidental rapid retypes. Save is cheap.
const saveLimiter = rateLimiter({
  windowMs: 60_000,
  max: 12,
  prefix: 'pricing:save',
});

// Recompute is expensive: walks all variants, hits Admin API. Cap to 3
// per 5 minutes per-IP so a panicked operator can't accidentally fire
// 50 of them and DOS the Shopify Admin API budget.
const recomputeLimiter = rateLimiter({
  windowMs: 5 * 60_000,
  max: 3,
  prefix: 'pricing:recompute',
});

const ratesSchema = z.object({
  gold_22k: z.number().nonnegative().max(1_000_000),
  gold_18k: z.number().nonnegative().max(1_000_000),
  gold_14k: z.number().nonnegative().max(1_000_000),
  silver_925: z.number().nonnegative().max(1_000_000),
  rose_gold: z.number().nonnegative().max(1_000_000),
  platinum: z.number().nonnegative().max(1_000_000),
  lab_diamond_per_carat: z.number().nonnegative().max(10_000_000),
});

// Separate payload for the customer-facing rate-bar visibility toggle.
// Saved alongside the rates but doesn't trigger a recompute.
const barSchema = z.object({ show: z.boolean() });

export type SaveRatesInput = z.infer<typeof ratesSchema>;
export type SaveRatesAndBarInput = SaveRatesInput & z.infer<typeof barSchema>;

export interface AdminRatesView {
  rates: SaveRatesInput;
  rows: MetalRateRow[];
  /** Current visibility of the customer-facing rate bar. */
  showRateBar: boolean;
}

async function rl(
  limiter: ReturnType<typeof rateLimiter>,
  msg: string
): Promise<void> {
  const ip = await getClientIp();
  const r = await limiter.check(ip);
  if (!r.allowed) {
    throw new Error(msg);
  }
}

export async function readMetalRatesForAdmin(): Promise<AdminRatesView> {
  await requireAdmin('editor');
  const [rates, rows, cms] = await Promise.all([
    readMetalRates(),
    readMetalRatesWithMeta(),
    readCmsMetalPricesShow(),
  ]);
  return { rates, rows, showRateBar: cms };
}

async function readCmsMetalPricesShow(): Promise<boolean> {
  try {
    const { readCms } = await import('@/lib/cms/store');
    const cms = await readCms();
    return cms.metalPrices?.show === true;
  } catch {
    return false;
  }
}

export async function saveMetalRatesAction(
  input: SaveRatesAndBarInput
): Promise<{ ok: true } | { ok: false; error: string }> {
  // Owner-gated: see header comment. Rate-rewrites are destructive.
  const actor = await requireAdmin('owner');
  await rl(saveLimiter, 'Too many save attempts, slow down.');

  const parsed = ratesSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  }
  const barParsed = barSchema.safeParse(input);
  if (!barParsed.success) {
    return { ok: false, error: 'Rate bar visibility must be true or false.' };
  }

  const result = await writeMetalRates(parsed.data, actor);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  // Mirror gold22/gold18/silver into the CMS JSON store so the
  // existing customer-facing rate bar (read by app/layout.tsx via
  // getMetalPrices) keeps showing the same numbers. Gold24 is not
  // tracked in the new system — leave whatever the bar currently
  // shows, and the admin can edit the bar separately if needed.
  try {
    await updateCms((d) => {
      const existing = d.metalPrices;
      return {
        ...d,
        metalPrices: {
          gold24: existing?.gold24 ?? 0,
          gold22: parsed.data.gold_22k,
          gold18: parsed.data.gold_18k,
          silver: parsed.data.silver_925,
          show: barParsed.data.show,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'pricing: CMS mirror failed (non-fatal; recompute still proceeds)'
    );
  }

  revalidatePath('/', 'layout');
  revalidatePath('/admin/metal-prices');

  await logAdminAction({
    actor,
    action: 'save_metal_rates',
    target: 'metal_prices',
    diff: { ...parsed.data, showRateBar: barParsed.data.show },
  });

  return { ok: true };
}

export async function previewRecomputeAction(): Promise<
  | { ok: true; plan: RecomputePlan }
  | { ok: false; error: string }
> {
  const actor = await requireAdmin('owner');
  await rl(recomputeLimiter, 'Too many recompute previews, slow down.');

  if (!isAdminApiConfigured()) {
    return {
      ok: false,
      error:
        'Shopify Admin API token not configured. Set SHOPIFY_ADMIN_API_TOKEN in your environment.',
    };
  }

  try {
    const plan = await buildRecomputePlan();
    await logAdminAction({
      actor,
      action: 'preview_recompute',
      target: 'metal_prices',
      diff: {
        total: plan.totals.total,
        toUpdate: plan.totals.toUpdate,
        skippedUnchanged: plan.totals.skippedUnchanged,
        skippedMissing: plan.totals.skippedMissing,
        skippedRate: plan.totals.skippedRate,
      },
    });
    return { ok: true, plan };
  } catch (err) {
    if (err instanceof ShopifyAdminConfigError) {
      return { ok: false, error: err.message };
    }
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg }, 'pricing: preview failed');
    return { ok: false, error: `Preview failed: ${msg}` };
  }
}

export async function executeRecomputeAction(): Promise<
  | { ok: true; result: RecomputeRunResult }
  | { ok: false; error: string }
> {
  const actor = await requireAdmin('owner');
  await rl(recomputeLimiter, 'Too many recompute runs, slow down.');

  if (!isAdminApiConfigured()) {
    return {
      ok: false,
      error:
        'Shopify Admin API token not configured. Set SHOPIFY_ADMIN_API_TOKEN in your environment.',
    };
  }

  try {
    const result = await executeRecompute(actor);
    await logAdminAction({
      actor,
      action: 'execute_recompute',
      target: 'metal_prices',
      diff: {
        runId: result.runId,
        status: result.status,
        total: result.productsTotal,
        updated: result.productsUpdated,
        skipped: result.productsSkipped,
        failed: result.productsFailed,
      },
    });
    revalidatePath('/shop');
    revalidatePath('/admin/metal-prices');
    return { ok: true, result };
  } catch (err) {
    if (err instanceof ShopifyAdminConfigError) {
      return { ok: false, error: err.message };
    }
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg }, 'pricing: execute failed');
    return { ok: false, error: `Recompute failed: ${msg}` };
  }
}
