/**
 * Invoice payload shapes.
 *
 * The invoice pipeline is split into pure stages (build → render) and
 * impure stages (allocate number, upload, email). These types describe
 * what flows between them.
 *
 * Money is stored as integer paise everywhere. Floats and rupees are
 * UI-only conveniences (`lib/products:inr`). Persisting paise as
 * BIGINT in Postgres avoids accumulating GST rounding drift.
 *
 * The shape intentionally matches CGST Rule 46 fields so the PDF
 * renderer is a pure data → JSX function. Anything Rule 46 needs
 * lives on this type.
 */

/** Indian fiscal year string. Always FY April → March of N → N+1. */
export type FiscalYear = `${number}-${number}`;

/** Two-digit GST state code as a string (preserves leading zero). */
export type StateCode = string;

/**
 * Resolved seller block. Loaded from INVOICE_SELLER_* env vars.
 * The pipeline refuses to render if any of these are missing so a
 * malformed invoice never reaches a customer.
 */
export type InvoiceSeller = {
  legalName: string;
  gstin: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  stateCode: StateCode;
  pin: string;
};

/** Buyer block, derived from the Shopify order's billing/shipping address. */
export type InvoiceBuyer = {
  name: string;
  email: string;
  phone: string | null;
  /** Shipping address used to derive place-of-supply. */
  shipAddressLine1: string;
  shipAddressLine2: string | null;
  shipCity: string;
  shipState: string;
  shipStateCode: StateCode;
  shipPin: string;
  shipCountry: string;
};

/**
 * One row in the invoice's items table. Money fields are paise.
 *
 * The MC (making charges) + hallmarkPaise + stoneAmountPaise are
 * captured from product metafields so the operator's PDP price
 * breakdown reproduces verbatim on the invoice. metalRatePerGramPaise
 * + metalWeightGrams form the metal-value subtotal Shopify charges
 * the customer.
 *
 * `taxableValuePaise` = metal value + MC + hallmark + stone amount.
 * GST is computed off taxableValuePaise.
 */
export type InvoiceLine = {
  /** Shopify product handle, used for re-lookup if we ever regenerate. */
  productHandle: string;
  /** Display name from Shopify. */
  productTitle: string;
  /** SKU / tag visible on the photo invoice's "Tag" row. May be empty. */
  sku: string;
  /** HSN code; defaulted from env (7113 jewellery). */
  hsn: string;
  /**
   * BIS hallmark purity stamp. Auto-derived from metal type:
   *   24K → "999", 22K → "916", 18K → "750", 14K → "585", Silver → "925".
   * Falls back to the metal label when no rule matches.
   */
  purity: string;
  /** Item quantity. Almost always 1 for fine jewellery. */
  quantity: number;
  /** Metal type, e.g. "Gold 22K", "Silver 925". Display string. */
  metalLabel: string;
  /**
   * Gross weight in grams (metal + stone). Operator may set this via the
   * `aneira.gross_weight_grams` metafield; otherwise computed as
   * net weight + stoneCarat × 0.2 (1 ct ≈ 0.2 g approximate fallback).
   */
  grossWeightGrams: number;
  /** Net metal weight in grams (after stone exclusion). */
  metalWeightGrams: number;
  /**
   * Value addition in grams (V.A on the LTM invoice). Operator may set
   * via `aneira.value_addition_grams`; defaults to 0 for products that
   * price entirely via ₹-denominated making charges.
   */
  valueAdditionGrams: number;
  /** Rate per gram in paise. From metal_rates metaobject on order day. */
  metalRatePerGramPaise: number;
  /** Stone gross weight in carats (0 when none). */
  stoneCarat: number;
  /** Stone amount in paise (rate per carat × carat, flat from metafield). */
  stoneAmountPaise: number;
  /** Making charge (₹), flat per piece. */
  makingChargePaise: number;
  /** Hallmark charge (₹), flat. Photo shows ₹50 per piece. */
  hallmarkChargePaise: number;
  /** Sum of metal value + MC + hallmark + stone amount, pre-GST. */
  taxableValuePaise: number;
};

/** GST split applied to the order. Mutually exclusive: intra OR inter. */
export type InvoiceTax =
  | {
      kind: 'intra-state';
      /** Both 1.5% on jewellery (3% total). */
      cgstRatePercent: number;
      sgstRatePercent: number;
      cgstPaise: number;
      sgstPaise: number;
    }
  | {
      kind: 'inter-state';
      /** 3% total for jewellery. */
      igstRatePercent: number;
      igstPaise: number;
    };

/**
 * Full invoice ready to render. Pure value — passing the same payload
 * twice produces identical PDFs (no Date.now() inside the renderer).
 */
export type InvoicePayload = {
  invoiceNumber: string;
  /** ISO date string (YYYY-MM-DD), order's "paid at" in IST. */
  invoiceDate: string;
  /** Same date — placed-on. Shown twice in the photo so we model both. */
  orderDate: string;
  fiscalYear: FiscalYear;
  /** Shopify order name, e.g. "#1042". */
  orderName: string;
  /** Shopify order GID (internal). */
  orderId: string;
  seller: InvoiceSeller;
  buyer: InvoiceBuyer;
  /** Place of supply = buyer ship state. Drives CGST+SGST vs IGST. */
  placeOfSupply: string;
  placeOfSupplyCode: StateCode;
  /** "Reverse Charge" flag per Rule 46(l). B2C jewellery = No. */
  reverseCharge: boolean;
  lines: InvoiceLine[];
  /** Sum of line.taxableValuePaise. */
  subtotalPaise: number;
  tax: InvoiceTax;
  /** Shipping charge as a separate line, or 0 (free above ₹50k). */
  shippingPaise: number;
  /** Grand total = subtotal + tax + shipping, rounded to whole rupee. */
  totalPaise: number;
  /** Grand total in words, per Rule 46(m). Built by lib/invoices/words. */
  totalInWords: string;
};
