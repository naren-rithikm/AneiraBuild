'use server';

/**
 * Server actions for the Shopify-backed cart. These wrap `lib/shopify/cart`
 * helpers with `next-safe-action` validation, request-IP forwarding, and
 * rate limiting.
 *
 * Phase 4 lands these alongside the legacy `actions/cart.ts` (which talks
 * to Prisma and will be removed in Phase 9). The client switches to these
 * actions in a follow-up commit once real Shopify env is wired and the
 * `StoreProvider` is rewritten to consume the server cart.
 */

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  addLines,
  discardCart,
  fetchCart,
  getOrCreateCart,
  removeLines,
  updateBuyerIdentity,
  updateLines,
} from '@/lib/shopify/cart';
import { cookies } from 'next/headers';
import { CART_COOKIE } from '@/lib/shopify/cart';
import { shapeCart, type CartSnapshot } from '@/lib/shopify/cart-shape';
import { cartLimiter } from '@/lib/rate-limit';
import { getBuyerIp } from '@/lib/request-context';
import {
  ConflictError,
  RateLimitError,
  UnauthorizedError,
  actionClient,
} from '@/lib/safe-action';
import { getCustomerAccessTokenInRouteHandler } from '@/lib/auth/session';
import { acquireReservation } from '@/lib/inventory/reservations';
import { logger } from '@/lib/logger';

const GID_RE = /^gid:\/\/shopify\/[A-Za-z]+\/[A-Za-z0-9_-]+$/;

const merchandiseIdSchema = z.string().regex(GID_RE, 'Invalid merchandise GID');
const lineIdSchema = z.string().regex(GID_RE, 'Invalid line GID');
const quantitySchema = z.number().int().min(1).max(99);

const addInputSchema = z.object({
  merchandiseId: merchandiseIdSchema,
  quantity: quantitySchema.default(1),
  attributes: z
    .array(z.object({ key: z.string().min(1), value: z.string() }))
    .max(20)
    .optional(),
});

const updateInputSchema = z.object({
  id: lineIdSchema,
  quantity: z.number().int().min(0).max(99),
  merchandiseId: merchandiseIdSchema.optional(),
});

const removeInputSchema = z.object({
  lineIds: z.array(lineIdSchema).min(1).max(50),
});

const buyerIdentitySchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().min(6).max(20).optional(),
  countryCode: z.string().length(2).optional(),
  customerAccessToken: z.string().min(1).optional(),
});

async function enforceCartRateLimit(): Promise<void> {
  const ip = (await getBuyerIp()) ?? 'anonymous';
  const result = await cartLimiter.check(ip);
  if (!result.allowed) {
    throw new RateLimitError(result.retryAfterMs);
  }
}

/**
 * Audit fix — every cart mutation requires a signed-in Shopify
 * Customer Account session. Without this gate a guest could call
 * `addToCartAction()` directly and bypass the client-side UI gate
 * the StoreProvider enforces, ending up with a Shopify cart +
 * checkoutUrl at raw variant prices (often ₹0 for pieces priced via
 * the metafield-driven jewellery formula). Reads work fine without
 * a session — only writes are gated.
 */
async function enforceSignedIn(): Promise<void> {
  const token = await getCustomerAccessTokenInRouteHandler();
  if (!token) {
    throw new UnauthorizedError('Sign in required to update the cart.');
  }
}

export type { CartSnapshot } from '@/lib/shopify/cart-shape';

export const getCartAction = actionClient
  .metadata({ actionName: 'cart.get' })
  .action(async (): Promise<{ cart: CartSnapshot | null }> => {
    const store = await cookies();
    const id = store.get(CART_COOKIE)?.value;
    if (!id) return { cart: null };
    const buyerIp = await getBuyerIp();
    const cart = await fetchCart(id, { buyerIp });
    return { cart: cart ? shapeCart(cart) : null };
  });

export const addToCartAction = actionClient
  .metadata({ actionName: 'cart.add' })
  .inputSchema(addInputSchema)
  .action(async ({ parsedInput }): Promise<{ cart: CartSnapshot }> => {
    await enforceSignedIn();
    await enforceCartRateLimit();
    const buyerIp = await getBuyerIp();
    const quantity = parsedInput.quantity ?? 1;

    // Stage H: acquire a 12-min inventory hold before adding to Shopify
    // cart. We resolve the cart up-front so the reservation can be keyed
    // by its id. `addLines` re-reads the cookie internally; it sees the
    // cart we just persisted and reuses it (no duplicate cartCreate).
    const cartForHold = await getOrCreateCart({ buyerIp });
    const reservation = await acquireReservation(
      cartForHold.id,
      parsedInput.merchandiseId,
      quantity,
    );
    if (!reservation.ok && reservation.reason === 'unavailable') {
      throw new ConflictError('This piece was just claimed by another buyer.');
    }
    if (!reservation.ok) {
      // lock_failed | db_error | db_unconfigured — best-effort, proceed.
      logger.warn(
        {
          reason: reservation.reason,
          variantId: parsedInput.merchandiseId,
          cartId: cartForHold.id,
        },
        'inventory: reservation skipped, proceeding with cart add',
      );
    }

    const cart = await addLines(
      [
        {
          merchandiseId: parsedInput.merchandiseId,
          quantity,
          attributes: parsedInput.attributes,
        },
      ],
      { buyerIp }
    );
    revalidatePath('/');
    return { cart: shapeCart(cart) };
  });

export const updateCartLineAction = actionClient
  .metadata({ actionName: 'cart.update' })
  .inputSchema(updateInputSchema)
  .action(async ({ parsedInput }): Promise<{ cart: CartSnapshot }> => {
    await enforceSignedIn();
    await enforceCartRateLimit();
    const buyerIp = await getBuyerIp();
    let cart;
    if (parsedInput.quantity === 0) {
      cart = await removeLines([parsedInput.id], { buyerIp });
    } else {
      cart = await updateLines(
        [
          {
            id: parsedInput.id,
            quantity: parsedInput.quantity,
            merchandiseId: parsedInput.merchandiseId,
          },
        ],
        { buyerIp }
      );
    }
    revalidatePath('/');
    return { cart: shapeCart(cart) };
  });

export const removeFromCartAction = actionClient
  .metadata({ actionName: 'cart.remove' })
  .inputSchema(removeInputSchema)
  .action(async ({ parsedInput }): Promise<{ cart: CartSnapshot }> => {
    await enforceSignedIn();
    await enforceCartRateLimit();
    const buyerIp = await getBuyerIp();
    const cart = await removeLines(parsedInput.lineIds, { buyerIp });
    revalidatePath('/');
    return { cart: shapeCart(cart) };
  });

export const clearCartAction = actionClient
  .metadata({ actionName: 'cart.clear' })
  .action(async (): Promise<{ cart: null }> => {
    await enforceSignedIn();
    await enforceCartRateLimit();
    await discardCart();
    // Force a fresh cart on next read by clearing the cookie. No Shopify call
    // needed — abandoned carts are GC'd by Shopify on their own schedule.
    revalidatePath('/');
    return { cart: null };
  });

export const updateBuyerIdentityAction = actionClient
  .metadata({ actionName: 'cart.buyerIdentity' })
  .inputSchema(buyerIdentitySchema)
  .action(async ({ parsedInput }): Promise<{ cart: CartSnapshot }> => {
    await enforceSignedIn();
    await enforceCartRateLimit();
    const buyerIp = await getBuyerIp();
    const cart = await updateBuyerIdentity(parsedInput, { buyerIp });
    revalidatePath('/');
    return { cart: shapeCart(cart) };
  });

/**
 * RSC-friendly helper. Use from a Server Component to get the cart for
 * initial render. Returns null when there's no cart cookie yet (don't
 * create one on a read — only on a mutation).
 */
export async function readCartForRSC(): Promise<CartSnapshot | null> {
  const store = await cookies();
  const id = store.get(CART_COOKIE)?.value;
  if (!id) return null;
  const buyerIp = await getBuyerIp();
  const cart = await fetchCart(id, { buyerIp });
  return cart ? shapeCart(cart) : null;
}

/**
 * RSC-friendly helper that ALWAYS returns a cart, creating one if needed.
 * Triggers a Set-Cookie — only safe to call where cookie mutation is
 * allowed (Route Handler / Server Action / Middleware). Do NOT call from
 * a page-level RSC.
 */
export async function ensureCartForRouteHandler(): Promise<CartSnapshot> {
  const buyerIp = await getBuyerIp();
  const cart = await getOrCreateCart({ buyerIp });
  return shapeCart(cart);
}

