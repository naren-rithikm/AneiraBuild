/**
 * Build a fully-populated `InvoicePayload` from a Shopify order
 * webhook payload + resolved FE products + metal rates.
 *
 * Pure (no IO). The orchestrator resolves IO upstream:
 *  - line_items[*].variant_id → FEProduct via Storefront API
 *  - metalRates fetched once via fetchMetalRates
 *
 * That separation makes this file easy to test against canned data,
 * which is the actual gate on whether the photo invoice's numbers
 * reproduce.
 *
 * Money model: webhook prices are decimal strings ("13890.00"). We
 * convert to paise on the way in so the pipeline never touches floats
 * during arithmetic.
 */

import {
  computeJewelleryPrice,
  type MetalRates,
} from '@/lib/jewellery-price';
import type { FEProduct } from '@/lib/catalog-types';
import { fiscalYearForDate, istIsoDate } from './fiscal-year';
import { computeTax, taxTotalPaise } from './tax-split';
import { amountInWords } from './words';
import { purityFromMetalKey } from './purity';
import type {
  InvoiceBuyer,
  InvoiceLine,
  InvoicePayload,
  InvoiceSeller,
} from './types';

// ── Shopify webhook payload, the subset we use ─────────────────────────
// Kept structural (not Zod-validated) so the build is tolerant to new
// fields. The orchestrator HMAC-verifies the payload upstream — by the
// time we see it, it's authentic Shopify.

export interface ShopifyAddress {
  first_name?: string | null;
  last_name?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  province?: string | null;
  /** Two-letter ISO province code (e.g. "TN", "KA"). NOT the GST code. */
  province_code?: string | null;
  country?: string | null;
  country_code?: string | null;
  zip?: string | null;
  phone?: string | null;
}

export interface ShopifyLineItem {
  product_id?: number | string | null;
  variant_id?: number | string | null;
  title?: string | null;
  name?: string | null;
  sku?: string | null;
  quantity: number;
  price: string;
}

export interface ShopifyOrderWebhook {
  /** Numeric order id (REST id, not GID). */
  id: number | string;
  /** Customer-visible name, e.g. "#1042". */
  name: string;
  email: string;
  phone?: string | null;
  /** ISO timestamp; we read it in IST for FY + dates. */
  processed_at?: string | null;
  created_at?: string | null;
  currency?: string;
  subtotal_price?: string;
  total_price?: string;
  total_shipping_price_set?: {
    shop_money?: { amount?: string };
  };
  shipping_lines?: Array<{ price?: string }>;
  billing_address?: ShopifyAddress | null;
  shipping_address?: ShopifyAddress | null;
  line_items: ShopifyLineItem[];
}

// ── Helpers ───────────────────────────────────────────────────────────

function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

function decimalStringToPaise(s: string | undefined | null): number {
  if (!s) return 0;
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return rupeesToPaise(n);
}

/**
 * Map Indian ISO-3166-2 subdivision code (the two-letter "TN" / "KA")
 * to GST state code (the two-digit "33" / "29"). Source: GSTN master.
 * Missing entries → "00" sentinel; the orchestrator logs + treats as
 * inter-state (safe default — IGST is collected once + auditor can
 * re-route if needed).
 */
const GST_STATE_CODE_BY_ISO: Record<string, string> = {
  AN: '35',
  AP: '37',
  AR: '12',
  AS: '18',
  BR: '10',
  CH: '04',
  CG: '22',
  CT: '22',
  DD: '26', // Daman & Diu / DNH merged
  DL: '07',
  DN: '26',
  GA: '30',
  GJ: '24',
  HR: '06',
  HP: '02',
  JK: '01',
  JH: '20',
  KA: '29',
  KL: '32',
  LA: '38', // Ladakh
  LD: '31',
  MP: '23',
  MH: '27',
  MN: '14',
  ML: '17',
  MZ: '15',
  NL: '13',
  OD: '21',
  OR: '21',
  PY: '34',
  PB: '03',
  RJ: '08',
  SK: '11',
  TN: '33',
  TS: '36',
  TR: '16',
  UK: '05',
  UA: '05',
  UP: '09',
  WB: '19',
};

export function gstStateCodeFromIso(iso: string | null | undefined): string {
  if (!iso) return '00';
  return GST_STATE_CODE_BY_ISO[iso.trim().toUpperCase()] ?? '00';
}

function joinName(addr: ShopifyAddress | null | undefined): string {
  if (!addr) return '';
  return [addr.first_name, addr.last_name].filter(Boolean).join(' ').trim();
}

/**
 * Build one invoice line from a Shopify line_item + the resolved FE
 * product. If pricing metafields are missing we degrade gracefully:
 * the row shows the Shopify line price as the taxable value, MC and
 * stone amount go to 0. Operator alert fires from the orchestrator
 * (see lib/logger usage there) — never silently bill a customer for
 * a price we couldn't break down.
 */
export function buildInvoiceLine(
  item: ShopifyLineItem,
  product: FEProduct | null,
  rates: MetalRates | null,
  hsn: string
): InvoiceLine {
  const lineTitle = item.title || item.name || product?.name || 'Item';
  const sku = (item.sku ?? '').trim();
  const breakup = product
    ? computeJewelleryPrice(product.pricing, rates ?? null)
    : null;

  if (!breakup) {
    // Pricing metafields missing → use Shopify's line total as the
    // taxable value, no detailed breakup. The PDF will show 0g, ₹0
    // MC, ₹0 stone, just the raw amount. Operator MUST fix metafields.
    const lineTaxablePaise =
      decimalStringToPaise(item.price) * (item.quantity || 1);
    return {
      productHandle: product?.id ?? '',
      productTitle: lineTitle,
      sku,
      hsn,
      purity: '',
      quantity: item.quantity || 1,
      metalLabel: '—',
      grossWeightGrams: 0,
      metalWeightGrams: 0,
      valueAdditionGrams: 0,
      metalRatePerGramPaise: 0,
      stoneCarat: 0,
      stoneAmountPaise: 0,
      makingChargePaise: 0,
      hallmarkChargePaise: 0,
      taxableValuePaise: lineTaxablePaise,
    };
  }

  // Use the metafield-driven breakup. Quantity multiplies the pre-tax
  // subtotal (jewellery is almost always quantity 1, but the model
  // supports n×piece).
  const qty = item.quantity || 1;
  const taxablePerPiece = rupeesToPaise(breakup.subtotal);
  // Gross weight fallback: net + stone-carat-as-grams (1 ct ≈ 0.2 g).
  // Approximate, replaced by the `aneira.gross_weight_grams` metafield
  // when the operator sets it (not yet read here — see
  // lib/shopify/adapter.ts when that lands).
  const grossWeightGrams = breakup.metalWeight + breakup.stoneWeight * 0.2;
  return {
    productHandle: product?.id ?? '',
    productTitle: lineTitle,
    sku,
    hsn,
    purity: purityFromMetalKey(product?.pricing?.metalType),
    quantity: qty,
    metalLabel: breakup.metalLabel,
    grossWeightGrams,
    metalWeightGrams: breakup.metalWeight,
    // Value addition (V.A) in grams is operator-set via the
    // `aneira.value_addition_grams` metafield. Defaulting to 0 until
    // that column is wired into the adapter; the V.A column on the
    // invoice then renders blank for these pieces, which matches the
    // current LTM workflow for jewellery priced via flat MC.
    valueAdditionGrams: 0,
    metalRatePerGramPaise: rupeesToPaise(breakup.metalRate),
    stoneCarat: breakup.stoneWeight,
    stoneAmountPaise: rupeesToPaise(breakup.stone) * qty,
    makingChargePaise: rupeesToPaise(breakup.making) * qty,
    // Hallmark is a flat ₹50/piece per BIS. Not in the metaobject /
    // metafield set today; the operator can add a metafield for it
    // later. For now: 0 (the partner's price formula doesn't carry it
    // and the customer paid only the breakup total).
    hallmarkChargePaise: 0,
    taxableValuePaise: taxablePerPiece * qty,
  };
}

/**
 * Build the full InvoicePayload — pure, deterministic given the
 * inputs.
 */
export function buildInvoicePayload(args: {
  order: ShopifyOrderWebhook;
  productsByVariantId: Map<string, FEProduct>;
  rates: MetalRates | null;
  seller: InvoiceSeller;
  hsn: string;
  invoiceNumber: string;
}): InvoicePayload {
  const { order, productsByVariantId, rates, seller, hsn, invoiceNumber } = args;
  const paidAt = order.processed_at || order.created_at || new Date().toISOString();
  const paidDate = new Date(paidAt);

  const lines: InvoiceLine[] = order.line_items.map((it) => {
    const vid = it.variant_id != null ? String(it.variant_id) : '';
    const product = vid ? productsByVariantId.get(vid) ?? null : null;
    return buildInvoiceLine(it, product, rates, hsn);
  });

  const subtotalPaise = lines.reduce((s, l) => s + l.taxableValuePaise, 0);

  const ship = order.shipping_address ?? order.billing_address ?? null;
  const billingName =
    joinName(order.billing_address) || joinName(ship) || order.email.split('@')[0] || '—';
  const shipStateCode = gstStateCodeFromIso(ship?.province_code);

  const buyer: InvoiceBuyer = {
    name: billingName,
    email: order.email,
    phone: order.phone ?? ship?.phone ?? null,
    shipAddressLine1: ship?.address1 ?? '',
    shipAddressLine2: ship?.address2 ?? null,
    shipCity: ship?.city ?? '',
    shipState: ship?.province ?? '',
    shipStateCode,
    shipPin: ship?.zip ?? '',
    shipCountry: ship?.country ?? 'India',
  };

  const tax = computeTax(subtotalPaise, seller.stateCode, shipStateCode);
  const shippingPaise =
    decimalStringToPaise(order.total_shipping_price_set?.shop_money?.amount) ||
    (order.shipping_lines ?? []).reduce(
      (s, l) => s + decimalStringToPaise(l.price),
      0
    );

  const taxPaise = taxTotalPaise(tax);
  const totalPaise = subtotalPaise + taxPaise + shippingPaise;

  return {
    invoiceNumber,
    invoiceDate: istIsoDate(paidDate),
    orderDate: istIsoDate(paidDate),
    fiscalYear: fiscalYearForDate(paidDate),
    orderName: order.name,
    orderId: String(order.id),
    seller,
    buyer,
    placeOfSupply: ship?.province || '—',
    placeOfSupplyCode: shipStateCode,
    reverseCharge: false,
    lines,
    subtotalPaise,
    tax,
    shippingPaise,
    totalPaise,
    totalInWords: amountInWords(totalPaise),
  };
}
