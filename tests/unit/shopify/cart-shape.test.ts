import { describe, expect, test } from 'vitest';
import { shapeCart } from '@/lib/shopify/cart-shape';
import type { ShopifyCart } from '@/lib/shopify/cart';

function makeCart(overrides: Partial<ShopifyCart> = {}): ShopifyCart {
  return {
    id: 'gid://shopify/Cart/abc',
    checkoutUrl: 'https://aneira.myshopify.com/cart/c/abc',
    totalQuantity: 2,
    cost: {
      subtotalAmount: { amount: '84000.00', currencyCode: 'INR' },
      totalAmount: { amount: '99120.00', currencyCode: 'INR' },
      totalTaxAmount: { amount: '15120.00', currencyCode: 'INR' },
    },
    lines: {
      nodes: [
        {
          id: 'gid://shopify/CartLine/1',
          quantity: 1,
          cost: {
            totalAmount: { amount: '42000.00', currencyCode: 'INR' },
            subtotalAmount: { amount: '42000.00', currencyCode: 'INR' },
          },
          merchandise: {
            id: 'gid://shopify/ProductVariant/100',
            title: '16"',
            availableForSale: true,
            quantityAvailable: 5,
            product: {
              id: 'gid://shopify/Product/10',
              handle: 'slim-rope-chain',
              title: 'Slim Rope Chain',
            },
            price: { amount: '42000.00', currencyCode: 'INR' },
            image: { url: 'https://cdn.shopify.com/a.jpg', altText: 'a' },
            selectedOptions: [{ name: 'Length', value: '16"' }],
          },
        },
      ],
    },
    buyerIdentity: {
      email: 'buyer@example.com',
      phone: null,
      countryCode: 'IN',
      customer: { id: 'gid://shopify/Customer/55' },
    },
    ...overrides,
  };
}

describe('shapeCart', () => {
  test('trims cart down to the wire-friendly shape', () => {
    const out = shapeCart(makeCart());
    expect(out).toEqual({
      id: 'gid://shopify/Cart/abc',
      checkoutUrl: 'https://aneira.myshopify.com/cart/c/abc',
      totalQuantity: 2,
      cost: expect.objectContaining({
        subtotalAmount: { amount: '84000.00', currencyCode: 'INR' },
        totalAmount: { amount: '99120.00', currencyCode: 'INR' },
        totalTaxAmount: { amount: '15120.00', currencyCode: 'INR' },
      }),
      lines: [
        {
          id: 'gid://shopify/CartLine/1',
          quantity: 1,
          totalAmount: { amount: '42000.00', currencyCode: 'INR' },
          subtotalAmount: { amount: '42000.00', currencyCode: 'INR' },
          merchandiseId: 'gid://shopify/ProductVariant/100',
          productHandle: 'slim-rope-chain',
          productTitle: 'Slim Rope Chain',
          variantTitle: '16"',
          availableForSale: true,
          quantityAvailable: 5,
          image: { url: 'https://cdn.shopify.com/a.jpg', altText: 'a' },
          price: { amount: '42000.00', currencyCode: 'INR' },
          selectedOptions: [{ name: 'Length', value: '16"' }],
        },
      ],
      buyerEmail: 'buyer@example.com',
      customerId: 'gid://shopify/Customer/55',
    });
  });

  test('handles zero lines', () => {
    const out = shapeCart(makeCart({ lines: { nodes: [] }, totalQuantity: 0 }));
    expect(out.lines).toEqual([]);
    expect(out.totalQuantity).toBe(0);
  });

  test('handles guest cart (no buyer identity)', () => {
    const out = shapeCart(
      makeCart({
        buyerIdentity: {
          email: null,
          phone: null,
          countryCode: null,
          customer: null,
        },
      })
    );
    expect(out.buyerEmail).toBeNull();
    expect(out.customerId).toBeNull();
  });

  test('handles null totalTaxAmount (tax not yet computed)', () => {
    const out = shapeCart(
      makeCart({
        cost: {
          subtotalAmount: { amount: '0.00', currencyCode: 'INR' },
          totalAmount: { amount: '0.00', currencyCode: 'INR' },
          totalTaxAmount: null,
        },
      })
    );
    expect(out.cost.totalTaxAmount).toBeNull();
  });
});
