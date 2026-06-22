import { describe, test, expect } from 'vitest';
import { renderInvoicePdf } from '@/lib/invoices/pdf';
import type { InvoicePayload } from '@/lib/invoices/types';

/**
 * Smoke test: the layout renders without throwing and produces a
 * non-empty PDF buffer with the correct magic bytes. Catches
 * StyleSheet errors, unknown @react-pdf props, and font issues that
 * would only surface at runtime.
 *
 * Does NOT assert pixel-level layout — visual review on a real
 * invoice is the gate for that.
 */
describe('renderInvoicePdf — smoke', () => {
  test('renders TN buyer invoice to a real PDF buffer', async () => {
    const payload: InvoicePayload = {
      invoiceNumber: 'ANE/2026-27/0001',
      invoiceDate: '2026-06-21',
      orderDate: '2026-06-21',
      fiscalYear: '2026-27',
      orderName: '#1042',
      orderId: '4242',
      seller: {
        legalName: 'Aneira',
        gstin: '33BYGPR7872G1ZZ',
        addressLine1: 'Door No. 404, MKN Road',
        addressLine2: 'Alandur',
        city: 'Chennai',
        state: 'Tamil Nadu',
        stateCode: '33',
        pin: '600016',
      },
      buyer: {
        name: 'Revathi',
        email: 'revathi@example.com',
        phone: '8610143967',
        shipAddressLine1: 'Secretariat Colony',
        shipAddressLine2: 'Kolathur',
        shipCity: 'Chennai',
        shipState: 'Tamil Nadu',
        shipStateCode: '33',
        shipPin: '600099',
        shipCountry: 'India',
      },
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      reverseCharge: false,
      lines: [
        {
          productHandle: 'rose-gold-arg-ring',
          productTitle: 'Rose Gold ARG 18K Ring',
          sku: 'ARG336',
          hsn: '7113',
          purity: '750',
          quantity: 1,
          metalLabel: 'Gold 18K',
          grossWeightGrams: 2.74,
          metalWeightGrams: 2.38,
          valueAdditionGrams: 0.521,
          metalRatePerGramPaise: 11_10_000,
          stoneCarat: 0,
          stoneAmountPaise: 1150_00,
          makingChargePaise: 488_00,
          hallmarkChargePaise: 0,
          taxableValuePaise: 33_914_00,
        },
      ],
      subtotalPaise: 33_914_00,
      tax: {
        kind: 'intra-state',
        cgstRatePercent: 1.5,
        sgstRatePercent: 1.5,
        cgstPaise: 50_871,
        sgstPaise: 50_871,
      },
      shippingPaise: 0,
      totalPaise: 35_017_42,
      totalInWords: 'Thirty Five Thousand Seventeen Rupees and Forty Two Paise Only',
    };

    const pdf = await renderInvoicePdf(payload);
    expect(pdf).toBeInstanceOf(Buffer);
    expect(pdf.length).toBeGreaterThan(1000); // PDFs are kilobytes
    // PDF magic header
    expect(pdf.slice(0, 4).toString('ascii')).toBe('%PDF');
  }, 30_000);
});
