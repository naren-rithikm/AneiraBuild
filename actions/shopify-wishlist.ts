'use server';

/**
 * Server actions for the Supabase-backed wishlist.
 *
 * Auth model: every mutation requires a Shopify Customer Account session
 * (customerId resolved from iron-session — see lib/auth/session.ts). Reads
 * also require auth so we never leak another customer's variants by URL
 * manipulation.
 */

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { actionClient, UnauthorizedError } from '@/lib/safe-action';
import { getSession } from '@/lib/auth/session';
import {
  addToWishlist,
  clearWishlist,
  listWishlistVariantIds,
  mergeWishlist,
  removeFromWishlist,
} from '@/lib/wishlist';
import {
  fetchProductsByIds,
  type CatalogRequestContext,
} from '@/lib/shopify/catalog';
import { getBuyerIp } from '@/lib/request-context';

const GID_RE = /^gid:\/\/shopify\/[A-Za-z]+\/[A-Za-z0-9_-]+$/;
const variantIdSchema = z.string().regex(GID_RE, 'Invalid variant GID');

async function requireCustomerId(): Promise<string> {
  const session = await getSession();
  if (!session.customerId) {
    throw new UnauthorizedError('You need to sign in to use the wishlist.');
  }
  return session.customerId;
}

export type WishlistEntry = {
  variantId: string;
  productHandle: string;
  productTitle: string;
  variantTitle: string;
  price: { amount: string; currencyCode: string };
  image: { url: string; altText: string | null } | null;
  availableForSale: boolean;
};

async function hydrate(variantIds: string[], ctx: CatalogRequestContext) {
  if (variantIds.length === 0) return [];
  // Hydrate via Storefront `nodes(ids:)`. Variant IDs aren't fetchable as
  // Products directly; resolve via their parent products instead. The
  // simpler path here: pass the variant GIDs and let Shopify return null
  // for any that no longer exist (we filter those out).
  const products = await fetchProductsByIds(variantIds, ctx);
  // Note: fetchProductsByIds expects Product GIDs. For variant resolution
  // a dedicated query is required in a follow-up. This stub returns an
  // empty hydration; Phase 7 SQL + bookkeeping is what unblocks the
  // backend — UI hydration lands when the dedicated variantById query is
  // added alongside the StoreProvider rewrite (see Phase 4 client TODO).
  void products;
  return [] as WishlistEntry[];
}

export const getWishlistAction = actionClient
  .metadata({ actionName: 'wishlist.get' })
  .action(async (): Promise<{ variantIds: string[]; entries: WishlistEntry[] }> => {
    const customerId = await requireCustomerId();
    const variantIds = await listWishlistVariantIds(customerId);
    const entries = await hydrate(variantIds, { buyerIp: await getBuyerIp() });
    return { variantIds, entries };
  });

export const toggleWishlistAction = actionClient
  .metadata({ actionName: 'wishlist.toggle' })
  .inputSchema(z.object({ variantId: variantIdSchema }))
  .action(
    async ({
      parsedInput,
    }): Promise<{ added: boolean; variantIds: string[] }> => {
      const customerId = await requireCustomerId();
      // Check existence rather than upserting-then-deleting so we have a
      // single canonical truth.
      const current = await listWishlistVariantIds(customerId);
      const already = current.includes(parsedInput.variantId);
      if (already) {
        await removeFromWishlist(customerId, parsedInput.variantId);
        revalidatePath('/account/wishlist');
        return {
          added: false,
          variantIds: current.filter((v) => v !== parsedInput.variantId),
        };
      }
      await addToWishlist(customerId, parsedInput.variantId);
      revalidatePath('/account/wishlist');
      return { added: true, variantIds: [parsedInput.variantId, ...current] };
    }
  );

export const clearWishlistAction = actionClient
  .metadata({ actionName: 'wishlist.clear' })
  .action(async (): Promise<{ cleared: true }> => {
    const customerId = await requireCustomerId();
    await clearWishlist(customerId);
    revalidatePath('/account/wishlist');
    return { cleared: true };
  });

export const mergeWishlistAction = actionClient
  .metadata({ actionName: 'wishlist.merge' })
  .inputSchema(z.object({ variantIds: z.array(variantIdSchema).max(200) }))
  .action(
    async ({ parsedInput }): Promise<{ added: number }> => {
      const customerId = await requireCustomerId();
      const added = await mergeWishlist(customerId, parsedInput.variantIds);
      revalidatePath('/account/wishlist');
      return { added };
    }
  );
