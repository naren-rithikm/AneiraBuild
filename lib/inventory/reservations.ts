import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { acquireVariantLock } from './lock';

const HOLD_DURATION_MS = 12 * 60 * 1000; // 12 minutes

export type AcquireResult =
  | { ok: true; reservationId: number; existing: boolean }
  | {
      ok: false;
      reason: 'unavailable' | 'lock_failed' | 'db_unconfigured' | 'db_error';
    };

/**
 * Acquire a 12-minute hold for (cartId, variantId, quantity).
 *
 *   - Acquires a Redis distributed lock on the variant first (defense in
 *     depth against the partial unique index race).
 *   - Inserts a 'held' reservation row; if one already exists for this
 *     cart+variant with status held|confirmed, returns `existing: true`
 *     and refreshes expires_at (idempotent for client retries).
 *   - A row held by a DIFFERENT cart triggers the partial unique index
 *     (variant_id where active) → 23505 → `unavailable`.
 *   - When Supabase is not configured, returns `db_unconfigured` and the
 *     caller MUST proceed without reservation (dev / unconfigured env).
 *
 * NEVER throws. Caller treats every non-`unavailable` failure as
 * best-effort (proceed with cart add).
 */
export async function acquireReservation(
  cartId: string,
  variantId: string,
  quantity: number,
): Promise<AcquireResult> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false, reason: 'db_unconfigured' };
  }
  if (quantity <= 0) {
    return { ok: false, reason: 'unavailable' };
  }

  const lock = await acquireVariantLock(variantId);
  if (!lock) {
    return { ok: false, reason: 'lock_failed' };
  }
  try {
    const supabase = getSupabase();

    // Inline expiry sweep — release any held rows for this variant whose
    // expires_at has passed. The daily Vercel cron does the bulk cleanup;
    // this sweep keeps the partial unique index correct between cron runs.
    await supabase
      .from('reservations')
      .update({ status: 'released', released_at: new Date().toISOString() })
      .eq('variant_id', variantId)
      .eq('status', 'held')
      .lt('expires_at', new Date().toISOString());

    // Same cart retrying for the same variant? Refresh and return.
    const { data: existing } = await supabase
      .from('reservations')
      .select('id')
      .eq('cart_id', cartId)
      .eq('variant_id', variantId)
      .in('status', ['held', 'confirmed'])
      .maybeSingle();

    if (existing) {
      await supabase
        .from('reservations')
        .update({
          expires_at: new Date(Date.now() + HOLD_DURATION_MS).toISOString(),
        })
        .eq('id', existing.id);
      return {
        ok: true,
        reservationId: existing.id as number,
        existing: true,
      };
    }

    const { data: inserted, error } = await supabase
      .from('reservations')
      .insert({
        cart_id: cartId,
        variant_id: variantId,
        quantity,
        status: 'held',
        expires_at: new Date(Date.now() + HOLD_DURATION_MS).toISOString(),
      })
      .select('id')
      .single();

    if (error) {
      // 23505 = unique constraint (partial unique index on variant_id
      // where active). A different cart already holds this variant.
      // 23P01 = exclusion constraint (legacy migration variant).
      if (error.code === '23505' || error.code === '23P01') {
        return { ok: false, reason: 'unavailable' };
      }
      logger.warn(
        { err: error.message, variantId, cartId },
        'inventory: reservation insert failed',
      );
      return { ok: false, reason: 'db_error' };
    }

    return {
      ok: true,
      reservationId: (inserted as { id: number }).id,
      existing: false,
    };
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err), variantId, cartId },
      'inventory: acquireReservation unexpected failure',
    );
    return { ok: false, reason: 'db_error' };
  } finally {
    await lock.release();
  }
}

/**
 * Transition held reservations to 'confirmed' for an order.
 *
 * We match by `variant_id` from the order's line items (Shopify's
 * `cart_token` is NOT the Storefront Cart GID we store as `cart_id`, so
 * we can't join on it). Each variant has at most one active hold by the
 * partial unique index, so this is unambiguous. Fire-and-forget.
 */
export async function confirmReservationsForOrder(
  variantIds: string[],
  shopifyOrderId: string,
): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  if (variantIds.length === 0) return;
  try {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('reservations')
      .update({
        status: 'confirmed',
        confirmed_at: new Date().toISOString(),
        shopify_order_id: shopifyOrderId,
      })
      .eq('status', 'held')
      .in('variant_id', variantIds);
    if (error) {
      logger.warn(
        { err: error.message, shopifyOrderId, variantIds },
        'inventory: confirm failed',
      );
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'inventory: confirm error',
    );
  }
}

/**
 * Transition reservations for an order to 'released'. Used on cancel.
 * Matches by `shopify_order_id` stamped at confirm time.
 */
export async function releaseReservationsForOrder(
  shopifyOrderId: string,
): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('reservations')
      .update({ status: 'released', released_at: new Date().toISOString() })
      .eq('shopify_order_id', shopifyOrderId)
      .in('status', ['held', 'confirmed']);
    if (error) {
      logger.warn(
        { err: error.message, shopifyOrderId },
        'inventory: release failed',
      );
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'inventory: release error',
    );
  }
}

/** Cron: release all 'held' reservations whose expires_at has passed. */
export async function expireOldReservations(): Promise<number> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return 0;
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('reservations')
      .update({ status: 'released', released_at: new Date().toISOString() })
      .eq('status', 'held')
      .lt('expires_at', new Date().toISOString())
      .select('id');
    if (error) {
      logger.warn({ err: error.message }, 'inventory: expire failed');
      return 0;
    }
    return data?.length ?? 0;
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'inventory: expire error',
    );
    return 0;
  }
}

/**
 * Extract variant GIDs from an `orders/create` webhook payload's line
 * items. Shopify sends `variant_id` as a NUMERIC admin id, not a GID, so
 * we coerce it to the Storefront GID form (`gid://shopify/ProductVariant/<id>`)
 * which is what we stored in the `reservations.variant_id` column at
 * addToCart time.
 */
export function extractVariantIdsFromOrder(
  payload: Record<string, unknown>,
): string[] {
  const lineItems = payload.line_items;
  if (!Array.isArray(lineItems)) return [];
  const ids: string[] = [];
  for (const item of lineItems) {
    if (!item || typeof item !== 'object') continue;
    const vid = (item as Record<string, unknown>).variant_id;
    if (typeof vid === 'number' && Number.isFinite(vid)) {
      ids.push(`gid://shopify/ProductVariant/${vid}`);
    } else if (typeof vid === 'string' && vid.length > 0) {
      // Already a GID, or a stringified numeric id.
      if (vid.startsWith('gid://')) {
        ids.push(vid);
      } else if (/^\d+$/.test(vid)) {
        ids.push(`gid://shopify/ProductVariant/${vid}`);
      }
    }
  }
  return ids;
}
