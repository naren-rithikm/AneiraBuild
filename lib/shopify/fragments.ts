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

// Per-product jewellery pricing metafields, checked in both the `aneira` and
// `custom` namespaces. Shared by the card + full product queries so the
// computed total price is available in product grids AND on the PDP. Each
// metafield must have Storefront API access enabled in Shopify or it comes
// back null.
const PRICING_METAFIELD_IDS = `
        { namespace: "aneira", key: "metal_type" }
        { namespace: "aneira", key: "metal_weight_grams" }
        { namespace: "aneira", key: "metal_rate" }
        { namespace: "aneira", key: "gold_discount" }
        { namespace: "aneira", key: "making_type" }
        { namespace: "aneira", key: "making_value" }
        { namespace: "aneira", key: "making_discount_pct" }
        { namespace: "aneira", key: "making_discount" }
        { namespace: "aneira", key: "stone_cost" }
        { namespace: "aneira", key: "stone_charge" }
        { namespace: "aneira", key: "stone_value" }
        { namespace: "aneira", key: "stone_rate" }
        { namespace: "aneira", key: "stone_type" }
        { namespace: "aneira", key: "stone_weight" }
        { namespace: "custom", key: "metal_type" }
        { namespace: "custom", key: "metal_weight_grams" }
        { namespace: "custom", key: "metal_rate" }
        { namespace: "custom", key: "gold_discount" }
        { namespace: "custom", key: "making_type" }
        { namespace: "custom", key: "making_value" }
        { namespace: "custom", key: "making_discount_pct" }
        { namespace: "custom", key: "making_discount" }
        { namespace: "custom", key: "stone_cost" }
        { namespace: "custom", key: "stone_charge" }
        { namespace: "custom", key: "stone_value" }
        { namespace: "custom", key: "stone_rate" }
        { namespace: "custom", key: "stone_type" }
        { namespace: "custom", key: "stone_weight" }
        { namespace: "custom", key: "jewellery_type" }
        { namespace: "custom", key: "jewelry_type" }
        { namespace: "custom", key: "type" }
        { namespace: "aneira", key: "jewellery_type" }
        { namespace: "custom", key: "diamond_color" }
        { namespace: "custom", key: "diamond_colour" }
        { namespace: "custom", key: "diamond_clarity" }
        { namespace: "aneira", key: "diamond_color" }
        { namespace: "aneira", key: "diamond_clarity" }
`;

export const ProductCardFragment = /* GraphQL */ `
  fragment ProductCardParts on Product {
    id
    handle
    title
    description
    tags
    productType
    availableForSale
    totalInventory
    priceRange {
      minVariantPrice {
        ...MoneyParts
      }
      maxVariantPrice {
        ...MoneyParts
      }
    }
    compareAtPriceRange {
      minVariantPrice {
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
    metafields(identifiers: [${PRICING_METAFIELD_IDS}]) {
      namespace
      key
      value
      type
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
    totalInventory
    priceRange {
      minVariantPrice {
        ...MoneyParts
      }
      maxVariantPrice {
        ...MoneyParts
      }
    }
    compareAtPriceRange {
      minVariantPrice {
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
        # Price-breakup inputs (shared with the card query). Each metafield must
        # have Storefront access enabled in Shopify or the value comes back
        # null. We check BOTH namespaces (aneira + custom) so the breakup still
        # renders when the operator forgets the namespace tweak.
        ${PRICING_METAFIELD_IDS}
        # Plain-text colour, if the operator uses a simple metafield.
        { namespace: "custom", key: "color" }
        { namespace: "custom", key: "colour" }
        { namespace: "aneira", key: "color" }
        # Operator-assigned product code (e.g. "A123"), shown at the top of
        # the PDP. Checked in both namespaces.
        { namespace: "custom", key: "product_id" }
        { namespace: "aneira", key: "product_id" }
        # Size in inches (Decimal) — shown on the PDP as inches + mm. Empty =
        # row hidden. Checked in both namespaces + a couple of key variants.
        { namespace: "custom", key: "size_in_inches" }
        { namespace: "aneira", key: "size_in_inches" }
        { namespace: "custom", key: "size_inches" }
        { namespace: "custom", key: "length_in_inches" }
        # Selectable sizes for the PDP dropdown (e.g. ring sizes). Accepts a
        # list metafield OR a comma-separated single-line value like "17,19".
        { namespace: "custom", key: "sizes" }
        { namespace: "aneira", key: "sizes" }
        { namespace: "custom", key: "size_options" }
        { namespace: "custom", key: "available_sizes" }
      ]
    ) {
      namespace
      key
      value
      type
    }
    # "Goes well with" — an operator-curated product_reference list metafield.
    # Checked in both namespaces; each referenced product is resolved to the
    # card fields (+ pricing metafields) needed to render a mini card. Requires
    # Storefront API access on the metafield.
    goesWellWith: metafield(namespace: "aneira", key: "goes_well_with") {
      references(first: 10) {
        nodes {
          ... on Product {
            id
            handle
            title
            description
            priceRange { minVariantPrice { ...MoneyParts } }
            compareAtPriceRange { minVariantPrice { ...MoneyParts } }
            images(first: 2) { nodes { ...ImageParts } }
            collections(first: 1) { nodes { handle title } }
            metafields(identifiers: [${PRICING_METAFIELD_IDS}]) {
              namespace
              key
              value
              type
            }
          }
        }
      }
    }
    goesWellWithCustom: metafield(namespace: "custom", key: "goes_well_with") {
      references(first: 10) {
        nodes {
          ... on Product {
            id
            handle
            title
            description
            priceRange { minVariantPrice { ...MoneyParts } }
            compareAtPriceRange { minVariantPrice { ...MoneyParts } }
            images(first: 2) { nodes { ...ImageParts } }
            collections(first: 1) { nodes { handle title } }
            metafields(identifiers: [${PRICING_METAFIELD_IDS}]) {
              namespace
              key
              value
              type
            }
          }
        }
      }
    }
    # Shopify's standard taxonomy colour (Color) — a metaobject reference; we
    # resolve it to the colour's label + swatch hex for display.
    colorPattern: metafield(namespace: "shopify", key: "color-pattern") {
      references(first: 1) {
        nodes {
          ... on Metaobject {
            label: field(key: "label") {
              value
            }
            swatch: field(key: "color") {
              value
            }
          }
        }
      }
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
