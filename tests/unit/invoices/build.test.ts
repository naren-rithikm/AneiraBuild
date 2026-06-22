import { describe, test, expect } from 'vitest';
import {
  buildInvoiceLine,
  buildInvoicePayload,
  gstStateCodeFromIso,
  type ShopifyOrderWebhook,
} from '@/lib/invoices/build';
import type { FEProduct } from '@/lib/catalog-types';
import type { InvoiceSeller } from '@/lib/invoices/types';

const SELLER: InvoiceSeller = {
  legalName: 'Aneira',
  gstin: '33BYGPR7872G1ZZ',
  addressLine1: 'Door No. 404, MKN Road',
  addressLine2: 'Alandur',
  city: 'Chennai',
  state: 'Tamil Nadu',
  stateCode: '33',
  pin: '600016',
};

// Build a FEProduct stub matching the photo invoice's piece:
// 9.918 g total weight × ₹13,890/g rate, MC 807, stone 5500.
function nakkasNecklace(): FEProduct {
  return {
    id: 'gid://shopify/Product/X',
    name: 'Nakkas Necklace',
    collection: 'Bridal',
    collectionKey: 'bridal-gold',
    price: 0,
    images: [],
    variants: [{ id: 'V1', size: '', price: 0, available: true }],
    pricing: {
      metalType: 'gold_22',
      metalWeight: 9.918,
      metalRate: 13890,
      makingType: 'per_gram',
      makingValue: 81.366,  // → MC ≈ ₹807 (9.918 × 81.366 ≈ 807)
      stoneCost: 5500,
      stoneType: 'colour-stone',
      stoneWeight: 0,
    },
  } as unknown as FEProduct;
}

describe('gstStateCodeFromIso', () => {
  test('maps common states', () => {
    expect(gstStateCodeFromIso('TN')).toBe('33');
    expect(gstStateCodeFromIso('KA')).toBe('29');
    expect(gstStateCodeFromIso('MH')).toBe('27');
    expect(gstStateCodeFromIso('DL')).toBe('07');
    expect(gstStateCodeFromIso('tn')).toBe('33'); // case-insensitive
  });

  test('unknown / null → 00 sentinel', () => {
    expect(gstStateCodeFromIso(null)).toBe('00');
    expect(gstStateCodeFromIso(undefined)).toBe('00');
    expect(gstStateCodeFromIso('ZZ')).toBe('00');
  });
});

describe('buildInvoiceLine', () => {
  test('full breakup row when metafields present', () => {
    const product = nakkasNecklace();
    const line = buildInvoiceLine(
      { quantity: 1, price: '148442.00', variant_id: 'V1' },
      product,
      { gold_22: 13890 },
      '7113'
    );
    expect(line.metalLabel).toBe('Gold 22K');
    expect(line.metalWeightGrams).toBe(9.918);
    expect(line.grossWeightGrams).toBe(9.918); // stoneCarat=0 → gross = net
    expect(line.purity).toBe('916');           // 22K → 916 hallmark
    expect(line.valueAdditionGrams).toBe(0);   // metafield not set, default 0
    // Rate is 13890 ₹/g → 13_89_000 paise/g
    expect(line.metalRatePerGramPaise).toBe(13_89_000);
    expect(line.makingChargePaise).toBeGreaterThan(0);
    expect(line.stoneAmountPaise).toBe(5500_00);
    expect(line.hsn).toBe('7113');
  });

  test('degrades when product is null — uses Shopify line price', () => {
    const line = buildInvoiceLine(
      { quantity: 2, price: '1000.00', variant_id: 'V1' },
      null,
      null,
      '7113'
    );
    expect(line.taxableValuePaise).toBe(2_000_00); // ₹1000 × 2 → 200000 paise
    expect(line.metalLabel).toBe('—');
    expect(line.makingChargePaise).toBe(0);
  });
});

describe('buildInvoicePayload — photo invoice reproduction', () => {
  // Buyer ships to TN. Intra-state → CGST + SGST split.
  const orderTN: ShopifyOrderWebhook = {
    id: 4242,
    name: '#1042',
    email: 'aarti@example.com',
    phone: '+919876543210',
    processed_at: '2026-06-21T08:00:00+05:30',
    currency: 'INR',
    line_items: [{ quantity: 1, price: '148442.00', variant_id: 'V1' }],
    billing_address: {
      first_name: 'Aarti',
      last_name: 'Sharma',
      address1: '1 Beach Road',
      city: 'Chennai',
      province: 'Tamil Nadu',
      province_code: 'TN',
      country: 'India',
      zip: '600028',
    },
    shipping_address: {
      first_name: 'Aarti',
      last_name: 'Sharma',
      address1: '1 Beach Road',
      city: 'Chennai',
      province: 'Tamil Nadu',
      province_code: 'TN',
      country: 'India',
      zip: '600028',
    },
  };

  test('TN buyer → CGST + SGST, totals reproduce photo', () => {
    const payload = buildInvoicePayload({
      order: orderTN,
      productsByVariantId: new Map([['V1', nakkasNecklace()]]),
      rates: { gold_22: 13890 },
      seller: SELLER,
      hsn: '7113',
      invoiceNumber: 'ANE/2026-27/0001',
    });
    expect(payload.invoiceNumber).toBe('ANE/2026-27/0001');
    expect(payload.fiscalYear).toBe('2026-27');
    expect(payload.tax.kind).toBe('intra-state');
    if (payload.tax.kind !== 'intra-state') throw new Error('narrow');
    expect(payload.tax.cgstPaise).toBeGreaterThan(0);
    expect(payload.tax.sgstPaise).toBeGreaterThan(0);
    // Sum of GST split equals 3% of subtotal (drift-free).
    expect(payload.tax.cgstPaise + payload.tax.sgstPaise).toBe(
      Math.round(payload.subtotalPaise * 0.03)
    );
    // Photo target: ₹1,48,442. Our reconstruction omits the photo's
    // ₹50 hallmark line (no metafield for it yet) and rebuilds the
    // ₹807 MC from a per-gram figure, so the total lands within ~₹60
    // of the photo. The shape (subtotal × 1.03 → total) is identical.
    expect(payload.totalPaise).toBeGreaterThan(14_830_000);
    expect(payload.totalPaise).toBeLessThan(14_850_000);
    expect(payload.totalInWords).toMatch(/^One Lakh Forty/);
    expect(payload.placeOfSupply).toBe('Tamil Nadu');
    expect(payload.placeOfSupplyCode).toBe('33');
  });

  test('KA buyer → IGST', () => {
    const orderKA = {
      ...orderTN,
      shipping_address: { ...orderTN.shipping_address!, province_code: 'KA', province: 'Karnataka' },
    };
    const payload = buildInvoicePayload({
      order: orderKA,
      productsByVariantId: new Map([['V1', nakkasNecklace()]]),
      rates: { gold_22: 13890 },
      seller: SELLER,
      hsn: '7113',
      invoiceNumber: 'ANE/2026-27/0002',
    });
    expect(payload.tax.kind).toBe('inter-state');
    expect(payload.placeOfSupplyCode).toBe('29');
  });

  test('reverseCharge always false for B2C', () => {
    const payload = buildInvoicePayload({
      order: orderTN,
      productsByVariantId: new Map(),
      rates: null,
      seller: SELLER,
      hsn: '7113',
      invoiceNumber: 'ANE/2026-27/0001',
    });
    expect(payload.reverseCharge).toBe(false);
  });
});
