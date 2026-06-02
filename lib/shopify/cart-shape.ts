import type { ShopifyCart } from '@/lib/shopify/cart';

/**
 * Wire-friendly projection of a Shopify cart. Drops GIDs and other
 * Storefront-internal noise that the client doesn't need; flattens
 * `lines.nodes` so consumers don't need to know about Connection shape.
 *
 * Lives in `lib/` rather than next to the server actions because Next.js
 * `'use server'` modules may only export async functions — pure helpers
 * like this need their own module.
 */
export function shapeCart(cart: ShopifyCart) {
  return {
    id: cart.id,
    checkoutUrl: cart.checkoutUrl,
    totalQuantity: cart.totalQuantity,
    cost: cart.cost,
    lines: cart.lines.nodes.map((l) => ({
      id: l.id,
      quantity: l.quantity,
      totalAmount: l.cost.totalAmount,
      subtotalAmount: l.cost.subtotalAmount,
      merchandiseId: l.merchandise.id,
      productHandle: l.merchandise.product.handle,
      productTitle: l.merchandise.product.title,
      variantTitle: l.merchandise.title,
      availableForSale: l.merchandise.availableForSale,
      quantityAvailable: l.merchandise.quantityAvailable,
      image: l.merchandise.image,
      price: l.merchandise.price,
      selectedOptions: l.merchandise.selectedOptions,
    })),
    buyerEmail: cart.buyerIdentity.email,
    customerId: cart.buyerIdentity.customer?.id ?? null,
  };
}

export type CartSnapshot = ReturnType<typeof shapeCart>;
