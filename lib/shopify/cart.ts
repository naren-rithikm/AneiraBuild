/**
 * Storefront Cart API helpers.
 *
 * Cart identity lives in an httpOnly cookie (`aneira_cart_id`) so it
 * survives across navigations and tabs but cannot be read from JS. Each
 * helper returns the full `ShopifyCart` shape so callers (server actions
 * or RSCs) can render new state immediately without a follow-up read.
 *
 * Wraps mutations in error normalisation: Shopify `userErrors[]` are
 * mapped to `ActionError` / domain errors so call sites get typed
 * failures instead of raw GraphQL payloads.
 */

import 'server-only';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import {
  ConflictError,
  NotFoundError,
  ActionError,
} from '@/lib/safe-action';
import type { ClientResponse } from '@shopify/storefront-api-client';
import { shopifyErrorMessage, storefrontRequest } from '@/lib/shopify/client';
import {
  CartBuyerIdentityUpdateMutation,
  CartCreateMutation,
  CartLinesAddMutation,
  CartLinesRemoveMutation,
  CartLinesUpdateMutation,
  GetCartQuery,
} from '@/lib/shopify/queries';

export const CART_COOKIE = 'aneira_cart_id';
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 30;

export type ShopifyMoney = { amount: string; currencyCode: string };

export type ShopifyCartLine = {
  id: string;
  quantity: number;
  cost: {
    totalAmount: ShopifyMoney;
    subtotalAmount: ShopifyMoney;
  };
  merchandise: {
    id: string;
    title: string;
    availableForSale: boolean;
    quantityAvailable: number | null;
    product: { id: string; handle: string; title: string };
    price: ShopifyMoney;
    image: { url: string; altText: string | null } | null;
    selectedOptions: Array<{ name: string; value: string }>;
  };
};

export type ShopifyCart = {
  id: string;
  checkoutUrl: string;
  totalQuantity: number;
  cost: {
    subtotalAmount: ShopifyMoney;
    totalAmount: ShopifyMoney;
    totalTaxAmount: ShopifyMoney | null;
  };
  lines: { nodes: ShopifyCartLine[] };
  buyerIdentity: {
    email: string | null;
    phone: string | null;
    countryCode: string | null;
    customer: { id: string } | null;
  };
};

type UserError = { field: string[] | null; message: string; code?: string | null };

export interface CartRequestContext {
  buyerIp?: string;
}

const cookieOptions = () =>
  ({
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: COOKIE_MAX_AGE_S,
  });

async function readCartIdCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(CART_COOKIE)?.value ?? null;
}

async function writeCartIdCookie(value: string): Promise<void> {
  const store = await cookies();
  store.set(CART_COOKIE, value, cookieOptions());
}

async function clearCartIdCookie(): Promise<void> {
  const store = await cookies();
  store.set(CART_COOKIE, '', { ...cookieOptions(), maxAge: 0 });
}

function handleUserErrors(userErrors: UserError[], op: string): void {
  if (userErrors.length === 0) return;
  const first = userErrors[0];
  const message = first.message || `Cart ${op} failed`;
  if (first.code === 'NOT_FOUND') throw new NotFoundError(message);
  if (first.code === 'INVENTORY_NOT_AVAILABLE' || first.code === 'INVALID_QUANTITY') {
    throw new ConflictError(message);
  }
  throw new ActionError('action_error', message);
}

function assertNoErrors<T>(res: ClientResponse<T>, op: string): T {
  if (res.errors || !res.data) {
    throw new ActionError('internal', shopifyErrorMessage(res.errors, `cart.${op}`));
  }
  return res.data;
}

// ---------------------------------------------------------------------------
// Create / read
// ---------------------------------------------------------------------------

export async function createCart(ctx: CartRequestContext = {}): Promise<ShopifyCart> {
  const res = await storefrontRequest<{
    cartCreate: { cart: ShopifyCart | null; userErrors: UserError[] };
  }>(CartCreateMutation, { variables: { input: {} }, buyerIp: ctx.buyerIp });
  const data = assertNoErrors(res, 'create');
  handleUserErrors(data.cartCreate.userErrors, 'create');
  const cart = data.cartCreate.cart;
  if (!cart) throw new ActionError('internal', 'cartCreate returned null cart');
  return cart;
}

export async function getOrCreateCart(
  ctx: CartRequestContext = {}
): Promise<ShopifyCart> {
  const id = await readCartIdCookie();
  if (id) {
    const existing = await fetchCart(id, ctx);
    if (existing) return existing;
    // Shopify GC'd the cart — fall through and create a new one.
    logger.info({ id }, 'cart: cookie cart id not found in Shopify, creating new');
  }
  const cart = await createCart(ctx);
  await writeCartIdCookie(cart.id);
  return cart;
}

export async function fetchCart(
  id: string,
  ctx: CartRequestContext = {}
): Promise<ShopifyCart | null> {
  const res = await storefrontRequest<{ cart: ShopifyCart | null }>(GetCartQuery, {
    variables: { id },
    buyerIp: ctx.buyerIp,
  });
  if (res.errors && !res.data) {
    throw new ActionError('internal', shopifyErrorMessage(res.errors, 'cart.fetch'));
  }
  return res.data?.cart ?? null;
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export interface AddLineInput {
  merchandiseId: string;
  quantity: number;
  attributes?: Array<{ key: string; value: string }>;
}

export async function addLines(
  lines: AddLineInput[],
  ctx: CartRequestContext = {}
): Promise<ShopifyCart> {
  const cart = await getOrCreateCart(ctx);
  const res = await storefrontRequest<{
    cartLinesAdd: { cart: ShopifyCart | null; userErrors: UserError[] };
  }>(CartLinesAddMutation, {
    variables: { cartId: cart.id, lines },
    buyerIp: ctx.buyerIp,
  });
  const data = assertNoErrors(res, 'addLines');
  handleUserErrors(data.cartLinesAdd.userErrors, 'addLines');
  const updated = data.cartLinesAdd.cart;
  if (!updated) throw new ActionError('internal', 'cartLinesAdd returned null cart');
  return updated;
}

export interface UpdateLineInput {
  id: string;
  quantity: number;
  merchandiseId?: string;
  attributes?: Array<{ key: string; value: string }>;
}

export async function updateLines(
  lines: UpdateLineInput[],
  ctx: CartRequestContext = {}
): Promise<ShopifyCart> {
  const id = await readCartIdCookie();
  if (!id) throw new NotFoundError('No active cart.');
  const res = await storefrontRequest<{
    cartLinesUpdate: { cart: ShopifyCart | null; userErrors: UserError[] };
  }>(CartLinesUpdateMutation, {
    variables: { cartId: id, lines },
    buyerIp: ctx.buyerIp,
  });
  const data = assertNoErrors(res, 'updateLines');
  handleUserErrors(data.cartLinesUpdate.userErrors, 'updateLines');
  const updated = data.cartLinesUpdate.cart;
  if (!updated) throw new ActionError('internal', 'cartLinesUpdate returned null cart');
  return updated;
}

export async function removeLines(
  lineIds: string[],
  ctx: CartRequestContext = {}
): Promise<ShopifyCart> {
  const id = await readCartIdCookie();
  if (!id) throw new NotFoundError('No active cart.');
  const res = await storefrontRequest<{
    cartLinesRemove: { cart: ShopifyCart | null; userErrors: UserError[] };
  }>(CartLinesRemoveMutation, {
    variables: { cartId: id, lineIds },
    buyerIp: ctx.buyerIp,
  });
  const data = assertNoErrors(res, 'removeLines');
  handleUserErrors(data.cartLinesRemove.userErrors, 'removeLines');
  const updated = data.cartLinesRemove.cart;
  if (!updated) throw new ActionError('internal', 'cartLinesRemove returned null cart');
  return updated;
}

export interface BuyerIdentityInput {
  email?: string;
  phone?: string;
  countryCode?: string;
  customerAccessToken?: string;
}

export async function updateBuyerIdentity(
  buyerIdentity: BuyerIdentityInput,
  ctx: CartRequestContext = {}
): Promise<ShopifyCart> {
  const cart = await getOrCreateCart(ctx);
  const res = await storefrontRequest<{
    cartBuyerIdentityUpdate: { cart: ShopifyCart | null; userErrors: UserError[] };
  }>(CartBuyerIdentityUpdateMutation, {
    variables: { cartId: cart.id, buyerIdentity },
    buyerIp: ctx.buyerIp,
  });
  const data = assertNoErrors(res, 'updateBuyerIdentity');
  handleUserErrors(data.cartBuyerIdentityUpdate.userErrors, 'updateBuyerIdentity');
  const updated = data.cartBuyerIdentityUpdate.cart;
  if (!updated) throw new ActionError('internal', 'cartBuyerIdentityUpdate returned null cart');
  return updated;
}

export async function discardCart(): Promise<void> {
  await clearCartIdCookie();
}
