#!/usr/bin/env node
/**
 * Render a sample invoice PDF to disk so the designer can eyeball the
 * layout without firing a real webhook. Usage:
 *
 *   npx tsx scripts/preview-invoice.mjs
 *
 * Writes to `preview-invoice.pdf` in the project root. Reads the same
 * pure renderer the orchestrator uses; no Supabase, Shopify, or Resend
 * dependencies, so it runs everywhere.
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Stub 'server-only' so the script can require server modules in a
// plain Node context (no Next.js runtime). Without this the import
// graph throws on first sight of `import 'server-only'`. Trick: drop
// a real empty stub file once + intercept resolution.
import { mkdirSync, writeFileSync as writeStub, existsSync } from 'node:fs';
const stubDir = join(process.cwd(), 'node_modules', '.preview-shim');
if (!existsSync(stubDir)) mkdirSync(stubDir, { recursive: true });
const stubFile = join(stubDir, 'server-only.js');
writeStub(stubFile, 'module.exports = {};');

import Module from 'node:module';
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'server-only') return stubFile;
  return origResolve.call(this, request, ...rest);
};

const { renderInvoicePdf } = await import('../lib/invoices/pdf.tsx');

const payload = {
  invoiceNumber: 'ANE/2026-27/0042',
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
    name: 'Revathi C/O Subramani',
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
      productTitle: 'Rose Gold ARG 18K — ARG Ring',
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
    {
      productHandle: 'aneira-beats-haram',
      productTitle: 'Aneira Beads — Beats Haram',
      sku: 'BH882',
      hsn: '7113',
      purity: '916',
      quantity: 1,
      metalLabel: 'Gold 22K',
      grossWeightGrams: 73.37,
      metalWeightGrams: 4.11,
      valueAdditionGrams: 0.777,
      metalRatePerGramPaise: 11_10_000,
      stoneCarat: 0,
      stoneAmountPaise: 7650_00,
      makingChargePaise: 6540_00,
      hallmarkChargePaise: 0,
      taxableValuePaise: 79_677_00,
    },
  ],
  subtotalPaise: 113_591_00,
  tax: {
    kind: 'intra-state',
    cgstRatePercent: 1.5,
    sgstRatePercent: 1.5,
    cgstPaise: 1_70_389,
    sgstPaise: 1_70_389,
  },
  shippingPaise: 0,
  totalPaise: 1_17_00_000,
  totalInWords: 'One Lakh Seventeen Thousand Rupees Only',
};

const pdf = await renderInvoicePdf(payload);
const out = join(process.cwd(), 'preview-invoice.pdf');
writeFileSync(out, pdf);
console.log(`✓ Wrote ${pdf.length} bytes to ${out}`);
