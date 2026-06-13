/**
 * Unit tests for the Customer Account API GraphQL client.
 * Mocks `@/lib/env` to inject a deterministic API URL and spies on
 * `global.fetch` at the file level (per `tests/integration/shopify-catalog.test.ts`).
 */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/env', () => ({
  env: {
    SHOPIFY_CUSTOMER_ACCOUNT_API_URL: 'https://example/graphql',
    SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID: 'test-client-id',
    NODE_ENV: 'test',
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  fetchCustomer,
  fetchOrders,
  fetchAddresses,
  fetchWishlist,
  CustomerApiError,
  CustomerApiUnauthorized,
} from '@/lib/shopify/customer-api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const fetchSpy = vi.spyOn(global, 'fetch');

describe('customer-api', () => {
  beforeEach(() => {
    fetchSpy.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // 1
  test('fetchCustomer parses a valid response', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: {
            id: 'gid://shopify/Customer/1',
            firstName: 'Asha',
            lastName: 'Iyer',
            emailAddress: { emailAddress: 'asha@example.com' },
            phoneNumber: { phoneNumber: '+919999999999' },
            defaultAddress: {
              id: 'gid://shopify/CustomerAddress/9',
              firstName: 'Asha',
              lastName: 'Iyer',
              address1: '1 Marina Rd',
              address2: null,
              city: 'Chennai',
              zoneCode: 'TN',
              zip: '600001',
              territoryCode: 'IN',
              phoneNumber: null,
            },
          },
        },
      })
    );

    const customer = await fetchCustomer('access-token');

    expect(customer.id).toBe('gid://shopify/Customer/1');
    expect(customer.firstName).toBe('Asha');
    expect(customer.emailAddress?.emailAddress).toBe('asha@example.com');
    expect(customer.defaultAddress?.city).toBe('Chennai');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example/graphql');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('access-token');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  // 2
  test('fetchCustomer throws CustomerApiUnauthorized on 401', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('unauthorized', { status: 401 })
    );

    await expect(fetchCustomer('bad-token')).rejects.toBeInstanceOf(
      CustomerApiUnauthorized
    );
  });

  // 3
  test('fetchCustomer throws CustomerApiError on GraphQL errors', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        errors: [{ message: 'field bad' }],
      })
    );

    await expect(fetchCustomer('access-token')).rejects.toBeInstanceOf(
      CustomerApiError
    );
    // And NOT the more specific Unauthorized subclass — it's a generic API err.
    await expect(
      (async () => {
        fetchSpy.mockResolvedValueOnce(
          jsonResponse({ errors: [{ message: 'x' }] })
        );
        return fetchCustomer('access-token');
      })()
    ).rejects.toMatchObject({ message: 'Customer Account API returned errors' });
  });

  // 4
  test('fetchCustomer throws CustomerApiError on non-2xx', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('boom', { status: 500 })
    );

    await expect(fetchCustomer('access-token')).rejects.toMatchObject({
      message: 'Customer Account API 500',
    });
  });

  // 5
  test('fetchOrders parses zero orders correctly', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: {
            orders: {
              edges: [],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      })
    );

    const result = await fetchOrders('access-token');
    expect(result.orders).toEqual([]);
    expect(result.pageInfo.hasNextPage).toBe(false);
    expect(result.pageInfo.endCursor).toBeNull();
  });

  // 6
  test('fetchOrders parses N orders and pagination', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: {
            orders: {
              edges: [
                {
                  node: {
                    id: 'gid://shopify/Order/1',
                    name: '#1001',
                    processedAt: '2026-06-01T10:00:00Z',
                    totalPrice: { amount: '85000', currencyCode: 'INR' },
                    financialStatus: 'PAID',
                    fulfillmentStatus: 'FULFILLED',
                    lineItems: {
                      edges: [
                        {
                          node: {
                            title: 'Ila Stack Trio',
                            quantity: 1,
                            variantTitle: 'Default',
                            totalPrice: { amount: '85000', currencyCode: 'INR' },
                            image: { url: 'https://cdn.shopify.com/x.jpg', altText: null },
                          },
                        },
                      ],
                    },
                  },
                },
                {
                  node: {
                    id: 'gid://shopify/Order/2',
                    name: '#1002',
                    processedAt: '2026-05-20T08:00:00Z',
                    totalPrice: { amount: '42000', currencyCode: 'INR' },
                    financialStatus: null,
                    fulfillmentStatus: null,
                    lineItems: { edges: [] },
                  },
                },
              ],
              pageInfo: { hasNextPage: true, endCursor: 'cursor-xyz' },
            },
          },
        },
      })
    );

    const result = await fetchOrders('access-token', { first: 10 });
    expect(result.orders).toHaveLength(2);
    expect(result.orders[0].name).toBe('#1001');
    expect(result.orders[1].financialStatus).toBeNull();
    expect(result.pageInfo.hasNextPage).toBe(true);
    expect(result.pageInfo.endCursor).toBe('cursor-xyz');

    // Confirm `first` variable made it into the request body.
    const init = fetchSpy.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as { variables: { first: number } };
    expect(body.variables.first).toBe(10);
  });

  // 7
  test('fetchOrders clamps `first` to the [1, 50] range', async () => {
    // Out-of-range high → clamped to 50.
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: {
            orders: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
          },
        },
      })
    );
    await fetchOrders('access-token', { first: 999 });
    const bodyHigh = JSON.parse(
      String((fetchSpy.mock.calls[0]?.[1] as RequestInit).body)
    ) as { variables: { first: number } };
    expect(bodyHigh.variables.first).toBe(50);

    // Out-of-range low → clamped to 1.
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: {
            orders: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
          },
        },
      })
    );
    await fetchOrders('access-token', { first: 0 });
    const bodyLow = JSON.parse(
      String((fetchSpy.mock.calls[1]?.[1] as RequestInit).body)
    ) as { variables: { first: number } };
    expect(bodyLow.variables.first).toBe(1);
  });

  // 8
  test('fetchAddresses returns the flattened address list', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: {
            addresses: {
              edges: [
                {
                  node: {
                    id: 'gid://shopify/CustomerAddress/1',
                    firstName: 'Asha',
                    lastName: 'Iyer',
                    address1: '1 Marina Rd',
                    address2: null,
                    city: 'Chennai',
                    zoneCode: 'TN',
                    zip: '600001',
                    territoryCode: 'IN',
                    phoneNumber: null,
                  },
                },
                {
                  node: {
                    id: 'gid://shopify/CustomerAddress/2',
                    firstName: 'Asha',
                    lastName: 'Iyer',
                    address1: '99 Anna Salai',
                    address2: 'Floor 4',
                    city: 'Chennai',
                    zoneCode: 'TN',
                    zip: '600002',
                    territoryCode: 'IN',
                    phoneNumber: '+919999999999',
                  },
                },
              ],
            },
          },
        },
      })
    );

    const addresses = await fetchAddresses('access-token');
    expect(addresses).toHaveLength(2);
    expect(addresses[0].id).toBe('gid://shopify/CustomerAddress/1');
    expect(addresses[1].address2).toBe('Floor 4');
  });

  // 9
  test('fetchWishlist returns [] when the metafield is missing', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: { metafield: null },
        },
      })
    );

    const wishlist = await fetchWishlist('access-token');
    expect(wishlist).toEqual([]);
  });

  // 10
  test('fetchWishlist parses the JSON value into a string array', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({
        data: {
          customer: {
            metafield: {
              id: 'gid://shopify/Metafield/1',
              namespace: 'aneira',
              key: 'wishlist',
              value: JSON.stringify([
                'gid://shopify/ProductVariant/1',
                'gid://shopify/ProductVariant/2',
              ]),
              type: 'list.product_reference',
            },
          },
        },
      })
    );

    const wishlist = await fetchWishlist('access-token');
    expect(wishlist).toEqual([
      'gid://shopify/ProductVariant/1',
      'gid://shopify/ProductVariant/2',
    ]);
  });
});
