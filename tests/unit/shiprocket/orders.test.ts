import { describe, test, expect } from 'vitest';
import { buildAdhocOrderPayload, mapShiprocketStatus } from '@/lib/shiprocket/orders';
import type { ShopifyOrderWebhook } from '@/lib/invoices/build';
import type { InvoicePayload } from '@/lib/invoices/types';

const SELLER = {
  legalName: 'Aneira',
  gstin: '33BYGPR7872G1ZZ',
  addressLine1: 'Door No. 404, MKN Road',
  addressLine2: 'Alandur',
  city: 'Chennai',
  state: 'Tamil Nadu',
  stateCode: '33',
  pin: '600016',
};

const BUYER = {
  name: 'Revathi',
  email: 'revathi@example.com',
  phone: '8610143967',
  shipAddressLine1: '1 Beach Road',
  shipAddressLine2: null,
  shipCity: 'Chennai',
  shipState: 'Tamil Nadu',
  shipStateCode: '33',
  shipPin: '600028',
  shipCountry: 'India',
};

function fixtureOrder(): ShopifyOrderWebhook {
  return {
    id: 4242,
    name: '#1042',
    email: 'revathi@example.com',
    phone: '8610143967',
    processed_at: '2026-06-21T08:00:00+05:30',
    currency: 'INR',
    line_items: [{ quantity: 1, price: '148442.00', variant_id: 'V1', sku: 'NK-1' }],
    billing_address: {
      first_name: 'Revathi',
      last_name: 'C/O Subramani',
      address1: '1 Beach Road',
      city: 'Chennai',
      province: 'Tamil Nadu',
      province_code: 'TN',
      country: 'India',
      zip: '600028',
    },
    shipping_address: {
      first_name: 'Revathi',
      last_name: 'C/O Subramani',
      address1: '1 Beach Road',
      city: 'Chennai',
      province: 'Tamil Nadu',
      province_code: 'TN',
      country: 'India',
      zip: '600028',
    },
  };
}

function fixtureInvoice(): InvoicePayload {
  return {
    invoiceNumber: 'ANE/2026-27/0001',
    invoiceDate: '2026-06-21',
    orderDate: '2026-06-21',
    fiscalYear: '2026-27',
    orderName: '#1042',
    orderId: '4242',
    seller: { ...SELLER, addressLine2: 'Alandur' },
    buyer: BUYER,
    placeOfSupply: 'Tamil Nadu',
    placeOfSupplyCode: '33',
    reverseCharge: false,
    lines: [
      {
        productHandle: 'nakkas-necklace',
        productTitle: 'Nakkas Necklace',
        sku: 'NK-1',
        hsn: '7113',
        purity: '916',
        quantity: 1,
        metalLabel: 'Gold 22K',
        grossWeightGrams: 9.918,
        metalWeightGrams: 9.918,
        valueAdditionGrams: 0,
        metalRatePerGramPaise: 13_89_000,
        stoneCarat: 0,
        stoneAmountPaise: 5500_00,
        makingChargePaise: 807_00,
        hallmarkChargePaise: 0,
        taxableValuePaise: 14_411_802,
      },
    ],
    subtotalPaise: 14_411_802,
    tax: {
      kind: 'intra-state',
      cgstRatePercent: 1.5,
      sgstRatePercent: 1.5,
      cgstPaise: 2_16_177,
      sgstPaise: 2_16_177,
    },
    shippingPaise: 0,
    totalPaise: 14_844_156,
    totalInWords: 'One Lakh Forty Eight Thousand Four Hundred Forty Two Rupees Only',
  };
}

describe('buildAdhocOrderPayload', () => {
  const defaults = { lengthCm: 6, breadthCm: 6, heightCm: 4, weightKg: 0.05 };

  test('maps a single-line jewellery order to Shiprocket adhoc payload', () => {
    const payload = buildAdhocOrderPayload({
      shopifyOrder: fixtureOrder(),
      invoice: fixtureInvoice(),
      pickupLocation: 'Aneira HQ',
      defaults,
    });
    expect(payload.order_id).toBe('4242');
    expect(payload.pickup_location).toBe('Aneira HQ');
    expect(payload.billing_customer_name).toBe('Revathi');
    expect(payload.billing_last_name).toBe('C/O Subramani');
    expect(payload.billing_pincode).toBe('600028');
    expect(payload.payment_method).toBe('Prepaid');
    expect(payload.shipping_is_billing).toBe(1);
    expect(payload.order_items).toHaveLength(1);
    expect(payload.order_items[0]).toMatchObject({
      name: 'Nakkas Necklace',
      sku: 'NK-1',
      units: 1,
    });
    // Weight scales with item count × default per-piece weight.
    expect(payload.weight).toBeCloseTo(0.05);
    expect(payload.length).toBe(6);
    expect(payload.breadth).toBe(6);
    expect(payload.height).toBe(4);
    // Sub-total in rupees, not paise.
    expect(payload.sub_total).toBe(Math.round(14_844_156 / 100));
    // Comment carries the invoice number for operator reconciliation.
    expect(payload.comment).toBe('Invoice ANE/2026-27/0001');
  });

  test('falls back when shipping_address missing → throws', () => {
    const order = fixtureOrder();
    order.shipping_address = null;
    order.billing_address = null;
    expect(() =>
      buildAdhocOrderPayload({
        shopifyOrder: order,
        invoice: fixtureInvoice(),
        pickupLocation: 'X',
        defaults,
      }),
    ).toThrow(/shipping or billing address/);
  });

  test('weight scales with multi-piece quantity', () => {
    const order = fixtureOrder();
    order.line_items = [
      { quantity: 3, price: '5000.00', variant_id: 'V1', sku: 'X' },
    ];
    const invoice = fixtureInvoice();
    invoice.lines[0].quantity = 3;
    const payload = buildAdhocOrderPayload({
      shopifyOrder: order,
      invoice,
      pickupLocation: 'X',
      defaults,
    });
    expect(payload.order_items[0].units).toBe(3);
    expect(payload.weight).toBeCloseTo(0.15); // 0.05 × 3
  });

  test('order_date is YYYY-MM-DD HH:mm', () => {
    const payload = buildAdhocOrderPayload({
      shopifyOrder: fixtureOrder(),
      invoice: fixtureInvoice(),
      pickupLocation: 'X',
      defaults,
    });
    expect(payload.order_date).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });
});

describe('mapShiprocketStatus', () => {
  test('canonical status_id mappings', () => {
    expect(mapShiprocketStatus(undefined, 6)).toBe('in-transit');
    expect(mapShiprocketStatus(undefined, 7)).toBe('delivered');
    expect(mapShiprocketStatus(undefined, 8)).toBe('cancelled');
    expect(mapShiprocketStatus(undefined, 9)).toBe('rto-initiated');
    expect(mapShiprocketStatus(undefined, 10)).toBe('rto-delivered');
    expect(mapShiprocketStatus(undefined, 17)).toBe('out-for-delivery');
    expect(mapShiprocketStatus(undefined, 18)).toBe('pickup-scheduled');
    expect(mapShiprocketStatus(undefined, 19)).toBe('pickup-scheduled');
    expect(mapShiprocketStatus(undefined, 20)).toBe('pickup-scheduled');
  });

  test('text-only fallback when status_id absent', () => {
    expect(mapShiprocketStatus('Delivered')).toBe('delivered');
    expect(mapShiprocketStatus('In Transit')).toBe('in-transit');
    expect(mapShiprocketStatus('Out For Delivery')).toBe('out-for-delivery');
    expect(mapShiprocketStatus('Cancelled')).toBe('cancelled');
    expect(mapShiprocketStatus('Pickup Scheduled')).toBe('pickup-scheduled');
    expect(mapShiprocketStatus('RTO Delivered')).toBe('rto-delivered');
    expect(mapShiprocketStatus('RTO Initiated')).toBe('rto-initiated');
  });

  test('returns null for unrecognised input', () => {
    expect(mapShiprocketStatus(undefined, undefined)).toBeNull();
    expect(mapShiprocketStatus('Some Future Status')).toBeNull();
    expect(mapShiprocketStatus('')).toBeNull();
  });
});
