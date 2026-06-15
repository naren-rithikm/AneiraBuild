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
import {
  actionClient,
  RateLimitError,
  UnauthorizedError,
} from '@/lib/safe-action';
import { getSession } from '@/lib/auth/session';
import {
  addToWishlist,
  clearWishlist,
  listWishlistVariantIds,
  mergeWishlist,
  removeFromWishlist,
} from '@/lib/wishlist';
import {
  fetchVariantsByIds,
  type CatalogRequestContext,
} from '@/lib/shopify/catalog';
import { getBuyerIp } from '@/lib/request-context';
import { logger } from '@/lib/logger';
import { wishlistLimiter } from '@/lib/rate-limit';

import { PRODUCT_VARIANT_GID_RE } from '@/lib/shopify/gid';

const variantIdSchema = z
  .string()
  .regex(PRODUCT_VARIANT_GID_RE, 'Invalid ProductVariant GID');

async function requireCustomerId(): Promise<string> {
  const session = await getSession();
  if (!session.customerId) {
    throw new UnauthorizedError('You need to sign in to use the wishlist.');
  }
  return session.customerId;
}

/**
 * Wishlist actions are session-authenticated, so per-customer throttle
 * is the right scope. Without this a single authenticated account can
 * spam toggle/get against Shopify and our Supabase write path. Throws
 * `RateLimitError` so `actionClient.handleServerError` returns
 * `{ code: 'rate_limited' }` to the caller.
 */
async function checkWishlistLimit(customerId: string): Promise<void> {
  const rl = await wishlistLimiter.check(customerId);
  if (!rl.allowed) {
    throw new RateLimitError(rl.retryAfterMs, 'Too many wishlist updates, slow down.');
  }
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

async function hydrate(
  variantIds: string[],
  ctx: CatalogRequestContext
): Promise<WishlistEntry[]> {
  if (variantIds.length === 0) return [];
  try {
    const nodes = await fetchVariantsByIds(variantIds, ctx);
    return nodes.map((v) => ({
      variantId: v.id,
      productHandle: v.product.handle,
      productTitle: v.product.title,
      variantTitle: v.title,
      price: v.price,
      image: v.image,
      availableForSale: v.availableForSale,
    }));
  } catch (err) {
    logger.warn(
      { err, count: variantIds.length },
      'wishlist: hydration failed — returning bare ids'
    );
    return [];
  }
}

export const getWishlistAction = actionClient
  .metadata({ actionName: 'wishlist.get' })
  .action(async (): Promise<{ variantIds: string[]; entries: WishlistEntry[] }> => {
    const customerId = await requireCustomerId();
    await checkWishlistLimit(customerId);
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
      await checkWishlistLimit(customerId);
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
    await checkWishlistLimit(customerId);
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
      await checkWishlistLimit(customerId);
      const added = await mergeWishlist(customerId, parsedInput.variantIds);
      revalidatePath('/account/wishlist');
      return { added };
    }
  );
