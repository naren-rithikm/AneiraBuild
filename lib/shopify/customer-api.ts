import 'server-only';
import { z } from 'zod';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

/**
 * GraphQL client for Shopify Customer Account API.
 *
 * Token is passed by the caller (typically read from the iron-sealed
 * session cookie via `lib/auth/session.ts`). This module does NOT touch
 * cookies — it stays pure so it's safely usable from both server
 * components and route handlers.
 *
 * All functions:
 *   - Throw `CustomerApiError` on non-2xx or GraphQL errors.
 *   - Throw `CustomerApiUnauthorized` on 401 — callers should trigger
 *     refresh + retry via `refreshAccessTokenIfNeeded`.
 *   - Log (without leaking access token) on every failure.
 *   - Return validated Zod-parsed data on success.
 */

export class CustomerApiError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'CustomerApiError';
  }
}

export class CustomerApiUnauthorized extends CustomerApiError {
  constructor(message: string = 'Customer Account API: 401 unauthorized') {
    super(message);
    this.name = 'CustomerApiUnauthorized';
  }
}

async function graphql<T>(
  accessToken: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const resp = await fetch(env.SHOPIFY_CUSTOMER_ACCOUNT_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (resp.status === 401) {
    throw new CustomerApiUnauthorized();
  }
  if (!resp.ok) {
    const text = await resp.text().catch(() => '<unreadable>');
    logger.warn({ status: resp.status, body: text.slice(0, 200) }, 'customer-api: non-2xx');
    throw new CustomerApiError(`Customer Account API ${resp.status}`);
  }

  const json = await resp.json();
  if (json.errors) {
    // Don't echo raw GraphQL errors to clients — log + generic message.
    logger.warn({ errors: json.errors }, 'customer-api: GraphQL errors');
    throw new CustomerApiError('Customer Account API returned errors');
  }
  return json.data as T;
}

// ── Schemas ─────────────────────────────────────────────────────

const MoneyV2Schema = z.object({
  amount: z.string(),
  currencyCode: z.string(),
});

const AddressSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  address1: z.string().nullable(),
  address2: z.string().nullable(),
  city: z.string().nullable(),
  zoneCode: z.string().nullable(),
  zip: z.string().nullable(),
  territoryCode: z.string().nullable(),
  phoneNumber: z.string().nullable(),
});
export type Address = z.infer<typeof AddressSchema>;

const CustomerProfileSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  emailAddress: z.object({ emailAddress: z.string() }).nullable(),
  phoneNumber: z.object({ phoneNumber: z.string() }).nullable().optional(),
  defaultAddress: AddressSchema.nullable(),
});
export type CustomerProfile = z.infer<typeof CustomerProfileSchema>;

const OrderLineItemSchema = z.object({
  title: z.string(),
  quantity: z.number(),
  image: z.object({ url: z.string(), altText: z.string().nullable() }).nullable(),
  variantTitle: z.string().nullable(),
  totalPrice: MoneyV2Schema,
});

/**
 * Tracking info from a single Shopify Fulfillment. Populated by Shiprocket
 * (or any other) channel app once the order is shipped — we render this on
 * /account/orders so the customer can tap straight through to the carrier
 * tracking page without leaving Aneira.
 */
const TrackingInfoSchema = z.object({
  number: z.string().nullable().optional(),
  company: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
}).nullable();

const FulfillmentSchema = z.object({
  id: z.string(),
  status: z.string().nullable().optional(),
  latestShipmentStatus: z.string().nullable().optional(),
  trackingInformation: z.array(TrackingInfoSchema).optional().default([]),
});

const OrderSchema = z.object({
  id: z.string(),
  name: z.string(),                // "#1001"
  processedAt: z.string(),
  totalPrice: MoneyV2Schema,
  financialStatus: z.string().nullable().optional(),
  fulfillmentStatus: z.string().nullable().optional(),
  lineItems: z.object({
    edges: z.array(z.object({ node: OrderLineItemSchema })),
  }),
  fulfillments: z.array(FulfillmentSchema).optional().default([]),
});
export type Order = z.infer<typeof OrderSchema>;
export type Fulfillment = z.infer<typeof FulfillmentSchema>;

const OrdersPageSchema = z.object({
  customer: z.object({
    orders: z.object({
      edges: z.array(z.object({ node: OrderSchema })),
      pageInfo: z.object({
        hasNextPage: z.boolean(),
        endCursor: z.string().nullable(),
      }),
    }),
  }),
});

const AddressesSchema = z.object({
  customer: z.object({
    addresses: z.object({
      edges: z.array(z.object({ node: AddressSchema })),
    }),
  }),
});

const MetafieldSchema = z.object({
  id: z.string().nullable(),
  namespace: z.string(),
  key: z.string(),
  value: z.string(),
  type: z.string(),
}).nullable();
const WishlistMetafieldSchema = z.object({
  customer: z.object({
    metafield: MetafieldSchema,
  }),
});

// ── Queries ─────────────────────────────────────────────────────

const CUSTOMER_QUERY = /* GraphQL */ `
  query CustomerProfile {
    customer {
      id
      firstName
      lastName
      emailAddress { emailAddress }
      phoneNumber { phoneNumber }
      defaultAddress {
        id firstName lastName address1 address2 city
        zoneCode zip territoryCode phoneNumber
      }
    }
  }
`;

export async function fetchCustomer(accessToken: string): Promise<CustomerProfile> {
  const data = await graphql<{ customer: unknown }>(accessToken, CUSTOMER_QUERY);
  return CustomerProfileSchema.parse(data.customer);
}

const ORDERS_QUERY = /* GraphQL */ `
  query CustomerOrders($first: Int!, $after: String) {
    customer {
      orders(first: $first, after: $after, sortKey: PROCESSED_AT, reverse: true) {
        edges {
          node {
            id
            name
            processedAt
            totalPrice { amount currencyCode }
            financialStatus
            fulfillmentStatus
            lineItems(first: 20) {
              edges {
                node {
                  title
                  quantity
                  variantTitle
                  totalPrice { amount currencyCode }
                  image { url altText }
                }
              }
            }
            fulfillments(first: 5) {
              id
              status
              latestShipmentStatus
              trackingInformation {
                number
                company
                url
              }
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

export async function fetchOrders(
  accessToken: string,
  opts: { first?: number; after?: string | null } = {},
): Promise<{
  orders: Order[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}> {
  const first = Math.min(Math.max(opts.first ?? 20, 1), 50);
  const data = await graphql<{ customer: unknown }>(accessToken, ORDERS_QUERY, {
    first,
    after: opts.after ?? null,
  });
  const parsed = OrdersPageSchema.parse(data);
  return {
    orders: parsed.customer.orders.edges.map((e) => e.node),
    pageInfo: parsed.customer.orders.pageInfo,
  };
}

const ADDRESSES_QUERY = /* GraphQL */ `
  query CustomerAddresses {
    customer {
      addresses(first: 20) {
        edges {
          node {
            id firstName lastName address1 address2 city
            zoneCode zip territoryCode phoneNumber
          }
        }
      }
    }
  }
`;

export async function fetchAddresses(accessToken: string): Promise<Address[]> {
  const data = await graphql<{ customer: unknown }>(accessToken, ADDRESSES_QUERY);
  return AddressesSchema.parse(data).customer.addresses.edges.map((e) => e.node);
}

// ── Wishlist metafield ──────────────────────────────────────────

const WISHLIST_NAMESPACE = 'aneira';
const WISHLIST_KEY = 'wishlist';

const WISHLIST_QUERY = /* GraphQL */ `
  query CustomerWishlist {
    customer {
      metafield(namespace: "${WISHLIST_NAMESPACE}", key: "${WISHLIST_KEY}") {
        id namespace key value type
      }
    }
  }
`;

const WISHLIST_MUTATION = /* GraphQL */ `
  mutation SetWishlist($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields { id namespace key value }
      userErrors { code field message }
    }
  }
`;

/**
 * Fetch the customer's wishlist as an array of Shopify variant GIDs.
 * Returns [] if the metafield is unset or unparseable.
 */
export async function fetchWishlist(accessToken: string): Promise<string[]> {
  const data = await graphql<{ customer: { metafield: unknown } }>(
    accessToken,
    WISHLIST_QUERY,
  );
  const parsed = WishlistMetafieldSchema.parse(data);
  const raw = parsed.customer.metafield?.value;
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((x): x is string => typeof x === 'string').slice(0, 200);
  } catch {
    return [];
  }
}

/**
 * Overwrite the customer's wishlist with the given variant GIDs.
 * The owner_id MUST be the customer's GID — we have to read it from the
 * profile first or accept it as an input.
 */
export async function setWishlist(
  accessToken: string,
  ownerId: string,
  variantIds: string[],
): Promise<void> {
  const sanitized = variantIds
    .filter((id): id is string => typeof id === 'string' && id.startsWith('gid://shopify/'))
    .slice(0, 200);
  await graphql<unknown>(accessToken, WISHLIST_MUTATION, {
    metafields: [{
      ownerId,
      namespace: WISHLIST_NAMESPACE,
      key: WISHLIST_KEY,
      type: 'list.product_reference',
      value: JSON.stringify(sanitized),
    }],
  });
}
