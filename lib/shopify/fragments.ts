/**
 * GraphQL fragments shared across queries + mutations.
 *
 * Tagged with the `#graphql` comment so @shopify/api-codegen-preset can
 * detect and type-generate them.
 */

export const MoneyFragment = /* GraphQL */ `
  fragment MoneyParts on MoneyV2 {
    amount
    currencyCode
  }
`;

export const ImageFragment = /* GraphQL */ `
  fragment ImageParts on Image {
    url
    altText
    width
    height
  }
`;

export const VariantFragment = /* GraphQL */ `
  fragment VariantParts on ProductVariant {
    id
    title
    availableForSale
    quantityAvailable
    selectedOptions {
      name
      value
    }
    price {
      ...MoneyParts
    }
    compareAtPrice {
      ...MoneyParts
    }
    image {
      ...ImageParts
    }
  }
  ${MoneyFragment}
  ${ImageFragment}
`;

export const ProductCardFragment = /* GraphQL */ `
  fragment ProductCardParts on Product {
    id
    handle
    title
    description
    tags
    priceRange {
      minVariantPrice {
        ...MoneyParts
      }
      maxVariantPrice {
        ...MoneyParts
      }
    }
    featuredImage {
      ...ImageParts
    }
    images(first: 4) {
      nodes {
        ...ImageParts
      }
    }
    collections(first: 5) {
      nodes {
        handle
        title
      }
    }
  }
  ${MoneyFragment}
  ${ImageFragment}
`;

export const ProductFullFragment = /* GraphQL */ `
  fragment ProductFullParts on Product {
    id
    handle
    title
    description
    descriptionHtml
    vendor
    productType
    tags
    availableForSale
    priceRange {
      minVariantPrice {
        ...MoneyParts
      }
      maxVariantPrice {
        ...MoneyParts
      }
    }
    images(first: 12) {
      nodes {
        ...ImageParts
      }
    }
    variants(first: 100) {
      nodes {
        ...VariantParts
      }
    }
    collections(first: 5) {
      nodes {
        handle
        title
      }
    }
    options {
      id
      name
      values
    }
    metafields(
      identifiers: [
        { namespace: "aneira", key: "specs" }
        { namespace: "aneira", key: "materials" }
        { namespace: "aneira", key: "care" }
        { namespace: "aneira", key: "dispatch_window" }
      ]
    ) {
      namespace
      key
      value
      type
    }
    seo {
      title
      description
    }
  }
  ${MoneyFragment}
  ${ImageFragment}
  ${VariantFragment}
`;

export const CartLineFragment = /* GraphQL */ `
  fragment CartLineParts on CartLine {
    id
    quantity
    cost {
      totalAmount {
        ...MoneyParts
      }
      subtotalAmount {
        ...MoneyParts
      }
    }
    merchandise {
      ... on ProductVariant {
        id
        title
        availableForSale
        quantityAvailable
        product {
          id
          handle
          title
        }
        price {
          ...MoneyParts
        }
        image {
          ...ImageParts
        }
        selectedOptions {
          name
          value
        }
      }
    }
  }
  ${MoneyFragment}
  ${ImageFragment}
`;

export const CartFragment = /* GraphQL */ `
  fragment CartParts on Cart {
    id
    checkoutUrl
    totalQuantity
    cost {
      subtotalAmount {
        ...MoneyParts
      }
      totalAmount {
        ...MoneyParts
      }
      totalTaxAmount {
        ...MoneyParts
      }
    }
    lines(first: 50) {
      nodes {
        ...CartLineParts
      }
    }
    buyerIdentity {
      email
      phone
      countryCode
      customer {
        id
      }
    }
  }
  ${MoneyFragment}
  ${CartLineFragment}
`;
