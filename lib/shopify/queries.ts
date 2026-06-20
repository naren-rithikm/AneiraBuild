/**
 * Storefront API query + mutation strings. Hand-written. When
 * `@shopify/api-codegen-preset` is wired and a real Storefront schema is
 * available, these become typed via codegen.
 */

import {
  CartFragment,
  ProductCardFragment,
  ProductFullFragment,
} from '@/lib/shopify/fragments';

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export const GetProductByHandleQuery = /* GraphQL */ `
  query GetProductByHandle($handle: String!) {
    product(handle: $handle) {
      ...ProductFullParts
    }
  }
  ${ProductFullFragment}
`;

export const ListCollectionsQuery = /* GraphQL */ `
  query ListCollections($first: Int!) {
    collections(first: $first, sortKey: TITLE) {
      nodes {
        handle
        title
      }
    }
  }
`;

// Store-wide daily metal/stone rates, kept in a single `metal_rates`
// metaobject entry (keys like gold_22, gold_18, silver, lab_diamond_rate).
// Editing the entry once updates every product's computed price.
export const MetalRatesQuery = /* GraphQL */ `
  query MetalRates {
    metaobjects(type: "metal_rates", first: 1) {
      nodes {
        fields {
          key
          value
        }
      }
    }
  }
`;

export const ListProductsQuery = /* GraphQL */ `
  query ListProducts($first: Int!, $after: String, $query: String, $sortKey: ProductSortKeys, $reverse: Boolean) {
    products(first: $first, after: $after, query: $query, sortKey: $sortKey, reverse: $reverse) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        ...ProductCardParts
      }
    }
  }
  ${ProductCardFragment}
`;

export const GetCollectionByHandleQuery = /* GraphQL */ `
  query GetCollectionByHandle(
    $handle: String!
    $first: Int!
    $after: String
    $sortKey: ProductCollectionSortKeys
    $reverse: Boolean
  ) {
    collection(handle: $handle) {
      handle
      title
      description
      image {
        url
        altText
      }
      products(first: $first, after: $after, sortKey: $sortKey, reverse: $reverse) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          ...ProductCardParts
        }
      }
    }
  }
  ${ProductCardFragment}
`;

export const GetNodesByIdsQuery = /* GraphQL */ `
  query GetNodesByIds($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Product {
        ...ProductCardParts
      }
    }
  }
  ${ProductCardFragment}
`;

export const GetVariantsByIdsQuery = /* GraphQL */ `
  query GetVariantsByIds($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        availableForSale
        quantityAvailable
        price {
          amount
          currencyCode
        }
        image {
          url
          altText
        }
        product {
          id
          handle
          title
        }
        selectedOptions {
          name
          value
        }
      }
    }
  }
`;

export const PredictiveSearchQuery = /* GraphQL */ `
  query PredictiveSearch($query: String!, $limit: Int = 6) {
    predictiveSearch(query: $query, limit: $limit, types: [PRODUCT, COLLECTION]) {
      products {
        ...ProductCardParts
      }
      collections {
        handle
        title
      }
    }
  }
  ${ProductCardFragment}
`;

export const ShopQuery = /* GraphQL */ `
  query Shop {
    shop {
      name
      primaryDomain {
        host
        url
      }
      paymentSettings {
        currencyCode
        countryCode
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

export const GetCartQuery = /* GraphQL */ `
  query GetCart($id: ID!) {
    cart(id: $id) {
      ...CartParts
    }
  }
  ${CartFragment}
`;

export const CartCreateMutation = /* GraphQL */ `
  mutation CartCreate($input: CartInput) {
    cartCreate(input: $input) {
      cart {
        ...CartParts
      }
      userErrors {
        field
        message
        code
      }
    }
  }
  ${CartFragment}
`;

export const CartLinesAddMutation = /* GraphQL */ `
  mutation CartLinesAdd($cartId: ID!, $lines: [CartLineInput!]!) {
    cartLinesAdd(cartId: $cartId, lines: $lines) {
      cart {
        ...CartParts
      }
      userErrors {
        field
        message
        code
      }
    }
  }
  ${CartFragment}
`;

export const CartLinesUpdateMutation = /* GraphQL */ `
  mutation CartLinesUpdate($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
    cartLinesUpdate(cartId: $cartId, lines: $lines) {
      cart {
        ...CartParts
      }
      userErrors {
        field
        message
        code
      }
    }
  }
  ${CartFragment}
`;

export const CartLinesRemoveMutation = /* GraphQL */ `
  mutation CartLinesRemove($cartId: ID!, $lineIds: [ID!]!) {
    cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
      cart {
        ...CartParts
      }
      userErrors {
        field
        message
        code
      }
    }
  }
  ${CartFragment}
`;

export const CartBuyerIdentityUpdateMutation = /* GraphQL */ `
  mutation CartBuyerIdentityUpdate($cartId: ID!, $buyerIdentity: CartBuyerIdentityInput!) {
    cartBuyerIdentityUpdate(cartId: $cartId, buyerIdentity: $buyerIdentity) {
      cart {
        ...CartParts
      }
      userErrors {
        field
        message
        code
      }
    }
  }
  ${CartFragment}
`;
