/**
 * Wishlist persistence — Supabase, server-only.
 *
 * Stores a per-customer set of Shopify variant GIDs. Product details for
 * rendering come from the Storefront API (`fetchProductsByIds`); we never
 * cache them locally.
 */

import 'server-only';
import { getSupabase } from '@/lib/supabase';

const TABLE = 'wishlist';

export interface WishlistRow {
  customer_id: string;
  variant_id: string;
  created_at: string;
}

export async function listWishlistVariantIds(customerId: string): Promise<string[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .select('variant_id, created_at')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`wishlist.list: ${error.message}`);
  return (data ?? []).map((r) => r.variant_id);
}

/**
 * Returns true if a new row was inserted, false if it already existed.
 */
export async function addToWishlist(
  customerId: string,
  variantId: string
): Promise<boolean> {
  const supabase = getSupabase();
  const { error, count } = await supabase
    .from(TABLE)
    .upsert(
      { customer_id: customerId, variant_id: variantId },
      { onConflict: 'customer_id,variant_id', ignoreDuplicates: true, count: 'exact' }
    );
  if (error) throw new Error(`wishlist.add: ${error.message}`);
  return (count ?? 0) > 0;
}

export async function removeFromWishlist(
  customerId: string,
  variantId: string
): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq('customer_id', customerId)
    .eq('variant_id', variantId);
  if (error) throw new Error(`wishlist.remove: ${error.message}`);
}

export async function clearWishlist(customerId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq('customer_id', customerId);
  if (error) throw new Error(`wishlist.clear: ${error.message}`);
}

/**
 * Merge an anonymous-session wishlist into a customer's wishlist on login.
 * Idempotent: existing rows untouched, new rows inserted, returns count
 * of newly-added rows.
 */
const MAX_MERGE_BATCH = 500;

export async function mergeWishlist(
  customerId: string,
  variantIds: string[]
): Promise<number> {
  if (variantIds.length === 0) return 0;
  if (variantIds.length > MAX_MERGE_BATCH) {
    throw new Error(
      `wishlist.merge: batch too large (${variantIds.length} > ${MAX_MERGE_BATCH})`
    );
  }
  const supabase = getSupabase();
  const rows = variantIds.map((variant_id) => ({ customer_id: customerId, variant_id }));
  const { error, count } = await supabase
    .from(TABLE)
    .upsert(rows, {
      onConflict: 'customer_id,variant_id',
      ignoreDuplicates: true,
      count: 'exact',
    });
  if (error) throw new Error(`wishlist.merge: ${error.message}`);
  return count ?? 0;
}
