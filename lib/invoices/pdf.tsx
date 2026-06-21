/**
 * Render an `InvoicePayload` to a PDF buffer.
 *
 * Uses `@react-pdf/renderer` — a pure JS PDF library (no headless
 * Chrome). Ships clean on Vercel; render time ≈ 80-200 ms per
 * single-line invoice. Type-checked JSX makes layout iterations safe.
 *
 * Layout follows CGST Rule 46:
 *   - Header: "TAX INVOICE" centred + seller block w/ GSTIN
 *   - Buyer block + place-of-supply + reverse charge No
 *   - Items table: photo-style breakup rows
 *   - Tax block: CGST + SGST OR IGST (mutually exclusive)
 *   - Total + total in words
 *   - Footer: declaration + authorized signatory
 *
 * Brand identity: keeps the cream / navy / gold palette but the PDF
 * is read on a phone or printed — we lean on type weight + structure
 * over decorative flourish. Cormorant headings + sans body.
 */

import 'server-only';
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  renderToBuffer,
} from '@react-pdf/renderer';
import type { ReactElement } from 'react';
import type { InvoicePayload, InvoiceLine } from './types';

// Money helpers — render in ₹ with Indian grouping, two decimals.
const inrFmt = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
function paiseToRs(paise: number): string {
  return inrFmt.format(paise / 100);
}

const COLOR = {
  ink: '#1A1A1A',
  navy: '#334F65',
  gold: '#C9A961',
  cream: '#FAF7F2',
  line: '#D8D2C5',
  muted: '#6B6B6B',
};

const styles = StyleSheet.create({
  page: {
    backgroundColor: '#FFFFFF',
    color: COLOR.ink,
    fontSize: 9,
    paddingTop: 28,
    paddingBottom: 28,
    paddingHorizontal: 32,
    fontFamily: 'Helvetica',
  },
  title: {
    textAlign: 'center',
    fontSize: 14,
    letterSpacing: 4,
    color: COLOR.navy,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 4,
  },
  subtitle: {
    textAlign: 'center',
    fontSize: 8,
    letterSpacing: 2,
    color: COLOR.muted,
    marginBottom: 14,
  },
  divider: {
    height: 1,
    backgroundColor: COLOR.line,
    marginVertical: 6,
  },
  goldRule: {
    height: 1,
    backgroundColor: COLOR.gold,
    marginVertical: 8,
  },
  row: { flexDirection: 'row' },
  half: { width: '50%', paddingRight: 8 },

  sellerBrand: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 13,
    color: COLOR.navy,
  },
  meta: { fontSize: 8, color: COLOR.muted, lineHeight: 1.55 },
  metaStrong: { color: COLOR.ink, fontFamily: 'Helvetica-Bold' },

  blockTitle: {
    fontSize: 8,
    letterSpacing: 1.6,
    color: COLOR.muted,
    marginBottom: 4,
    fontFamily: 'Helvetica-Bold',
  },
  blockBody: { fontSize: 9, lineHeight: 1.5 },

  invoiceMeta: {
    flexDirection: 'row',
    marginTop: 10,
    marginBottom: 12,
    backgroundColor: COLOR.cream,
    padding: 8,
  },
  invoiceMetaCol: { width: '33%' },
  invoiceMetaKey: {
    fontSize: 7,
    color: COLOR.muted,
    letterSpacing: 1.2,
    fontFamily: 'Helvetica-Bold',
  },
  invoiceMetaValue: { fontSize: 10, color: COLOR.ink, marginTop: 2 },

  table: { marginTop: 6, borderColor: COLOR.line, borderWidth: 1 },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: COLOR.navy,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  tableHeaderCell: {
    color: '#FFFFFF',
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  tableRow: {
    flexDirection: 'row',
    borderTopColor: COLOR.line,
    borderTopWidth: 1,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  tableCell: { fontSize: 8.5, color: COLOR.ink, textAlign: 'center' },
  // Column widths total to 100. Sized for a single-line jewellery
  // breakup row similar to the photo.
  colDesc: { width: '26%', textAlign: 'left' },
  colHsn: { width: '8%' },
  colMetal: { width: '12%' },
  colWeight: { width: '8%' },
  colRate: { width: '12%' },
  colMC: { width: '10%' },
  colStone: { width: '12%' },
  colTaxable: { width: '12%', textAlign: 'right' },

  totalsBox: {
    marginTop: 12,
    flexDirection: 'row',
  },
  totalsLeft: { width: '60%', paddingRight: 12 },
  totalsRight: {
    width: '40%',
    borderColor: COLOR.line,
    borderWidth: 1,
    padding: 8,
  },
  totalsLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  totalsKey: { fontSize: 9, color: COLOR.ink },
  totalsValue: { fontSize: 9, color: COLOR.ink, fontFamily: 'Helvetica-Bold' },
  grandLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 6,
    marginTop: 4,
    borderTopColor: COLOR.gold,
    borderTopWidth: 1,
  },
  grandLabel: { fontSize: 11, color: COLOR.navy, fontFamily: 'Helvetica-Bold' },
  grandValue: { fontSize: 12, color: COLOR.navy, fontFamily: 'Helvetica-Bold' },

  wordsBox: {
    marginTop: 10,
    padding: 8,
    backgroundColor: COLOR.cream,
  },
  wordsKey: {
    fontSize: 7,
    color: COLOR.muted,
    letterSpacing: 1.2,
    fontFamily: 'Helvetica-Bold',
  },
  wordsValue: { fontSize: 9.5, marginTop: 2, color: COLOR.ink },

  declarationsBox: { marginTop: 14, fontSize: 8, color: COLOR.muted, lineHeight: 1.5 },
  declarationsTitle: {
    fontSize: 8,
    letterSpacing: 1.6,
    color: COLOR.muted,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 4,
  },

  signRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 22,
  },
  signBlock: { width: 180, textAlign: 'center' },
  signLine: {
    borderTopColor: COLOR.ink,
    borderTopWidth: 1,
    marginBottom: 4,
    marginTop: 22,
  },
  signLabel: {
    fontSize: 8,
    color: COLOR.muted,
    letterSpacing: 1.2,
    textAlign: 'center',
  },

  footerNote: {
    position: 'absolute',
    bottom: 14,
    left: 32,
    right: 32,
    textAlign: 'center',
    fontSize: 7,
    color: COLOR.muted,
    letterSpacing: 0.8,
  },
});

function LineRow({ line }: { line: InvoiceLine }) {
  const desc = [line.productTitle, line.sku ? `SKU ${line.sku}` : '']
    .filter(Boolean)
    .join('\n');
  return (
    <View style={styles.tableRow}>
      <Text style={[styles.tableCell, styles.colDesc]}>{desc}</Text>
      <Text style={[styles.tableCell, styles.colHsn]}>{line.hsn}</Text>
      <Text style={[styles.tableCell, styles.colMetal]}>{line.metalLabel}</Text>
      <Text style={[styles.tableCell, styles.colWeight]}>
        {line.metalWeightGrams ? `${line.metalWeightGrams.toFixed(3)} g` : '—'}
      </Text>
      <Text style={[styles.tableCell, styles.colRate]}>
        {line.metalRatePerGramPaise
          ? `Rs ${paiseToRs(line.metalRatePerGramPaise)}`
          : '—'}
      </Text>
      <Text style={[styles.tableCell, styles.colMC]}>
        {line.makingChargePaise ? `Rs ${paiseToRs(line.makingChargePaise)}` : '—'}
      </Text>
      <Text style={[styles.tableCell, styles.colStone]}>
        {line.stoneAmountPaise ? `Rs ${paiseToRs(line.stoneAmountPaise)}` : '—'}
      </Text>
      <Text style={[styles.tableCell, styles.colTaxable]}>
        Rs {paiseToRs(line.taxableValuePaise)}
      </Text>
    </View>
  );
}

export function InvoiceDocument({ payload }: { payload: InvoicePayload }): ReactElement {
  const { seller, buyer, lines, tax } = payload;
  return (
    <Document
      title={`Tax Invoice ${payload.invoiceNumber}`}
      author={seller.legalName}
      subject={`Tax Invoice for order ${payload.orderName}`}
      creator="Aneira"
      producer="Aneira"
    >
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>TAX INVOICE</Text>
        <Text style={styles.subtitle}>Original for Recipient</Text>

        <View style={styles.row}>
          <View style={styles.half}>
            <Text style={styles.sellerBrand}>{seller.legalName}</Text>
            <Text style={styles.meta}>
              {seller.addressLine1}
              {seller.addressLine2 ? `\n${seller.addressLine2}` : ''}
              {`\n${seller.city}, ${seller.state} ${seller.pin}`}
              {`\n`}
              <Text style={styles.metaStrong}>GSTIN:</Text> {seller.gstin}
              {`\n`}
              <Text style={styles.metaStrong}>State Code:</Text> {seller.stateCode}
            </Text>
          </View>
          <View style={styles.half}>
            <Text style={styles.blockTitle}>BILL TO</Text>
            <Text style={styles.blockBody}>
              {buyer.name}
              {`\n${buyer.email}`}
              {buyer.phone ? `\n${buyer.phone}` : ''}
              {`\n\n${buyer.shipAddressLine1}`}
              {buyer.shipAddressLine2 ? `\n${buyer.shipAddressLine2}` : ''}
              {`\n${buyer.shipCity}, ${buyer.shipState} ${buyer.shipPin}`}
              {`\n${buyer.shipCountry}`}
            </Text>
          </View>
        </View>

        <View style={styles.invoiceMeta}>
          <View style={styles.invoiceMetaCol}>
            <Text style={styles.invoiceMetaKey}>INVOICE NO</Text>
            <Text style={styles.invoiceMetaValue}>{payload.invoiceNumber}</Text>
          </View>
          <View style={styles.invoiceMetaCol}>
            <Text style={styles.invoiceMetaKey}>INVOICE DATE</Text>
            <Text style={styles.invoiceMetaValue}>{payload.invoiceDate}</Text>
          </View>
          <View style={styles.invoiceMetaCol}>
            <Text style={styles.invoiceMetaKey}>ORDER</Text>
            <Text style={styles.invoiceMetaValue}>{payload.orderName}</Text>
          </View>
        </View>

        <View style={styles.row}>
          <View style={styles.half}>
            <Text style={styles.meta}>
              <Text style={styles.metaStrong}>Place of Supply:</Text>{' '}
              {payload.placeOfSupply} ({payload.placeOfSupplyCode})
            </Text>
          </View>
          <View style={styles.half}>
            <Text style={styles.meta}>
              <Text style={styles.metaStrong}>Reverse Charge:</Text>{' '}
              {payload.reverseCharge ? 'Yes' : 'No'}
            </Text>
          </View>
        </View>

        <View style={styles.goldRule} />

        {/* Items table */}
        <View style={styles.table}>
          <View style={styles.tableHeaderRow}>
            <Text style={[styles.tableHeaderCell, styles.colDesc, { textAlign: 'left' }]}>
              ITEM
            </Text>
            <Text style={[styles.tableHeaderCell, styles.colHsn]}>HSN</Text>
            <Text style={[styles.tableHeaderCell, styles.colMetal]}>METAL</Text>
            <Text style={[styles.tableHeaderCell, styles.colWeight]}>WEIGHT</Text>
            <Text style={[styles.tableHeaderCell, styles.colRate]}>RATE/g</Text>
            <Text style={[styles.tableHeaderCell, styles.colMC]}>MC</Text>
            <Text style={[styles.tableHeaderCell, styles.colStone]}>STONE</Text>
            <Text style={[styles.tableHeaderCell, styles.colTaxable, { textAlign: 'right' }]}>
              TAXABLE
            </Text>
          </View>
          {lines.map((l, i) => (
            <LineRow key={i} line={l} />
          ))}
        </View>

        {/* Totals */}
        <View style={styles.totalsBox}>
          <View style={styles.totalsLeft}>
            <View style={styles.wordsBox}>
              <Text style={styles.wordsKey}>AMOUNT IN WORDS</Text>
              <Text style={styles.wordsValue}>{payload.totalInWords}</Text>
            </View>
          </View>
          <View style={styles.totalsRight}>
            <View style={styles.totalsLine}>
              <Text style={styles.totalsKey}>Taxable value</Text>
              <Text style={styles.totalsValue}>Rs {paiseToRs(payload.subtotalPaise)}</Text>
            </View>
            {tax.kind === 'intra-state' ? (
              <>
                <View style={styles.totalsLine}>
                  <Text style={styles.totalsKey}>
                    CGST ({tax.cgstRatePercent}%)
                  </Text>
                  <Text style={styles.totalsValue}>Rs {paiseToRs(tax.cgstPaise)}</Text>
                </View>
                <View style={styles.totalsLine}>
                  <Text style={styles.totalsKey}>
                    SGST ({tax.sgstRatePercent}%)
                  </Text>
                  <Text style={styles.totalsValue}>Rs {paiseToRs(tax.sgstPaise)}</Text>
                </View>
              </>
            ) : (
              <View style={styles.totalsLine}>
                <Text style={styles.totalsKey}>IGST ({tax.igstRatePercent}%)</Text>
                <Text style={styles.totalsValue}>Rs {paiseToRs(tax.igstPaise)}</Text>
              </View>
            )}
            {payload.shippingPaise > 0 && (
              <View style={styles.totalsLine}>
                <Text style={styles.totalsKey}>Shipping</Text>
                <Text style={styles.totalsValue}>
                  Rs {paiseToRs(payload.shippingPaise)}
                </Text>
              </View>
            )}
            <View style={styles.grandLine}>
              <Text style={styles.grandLabel}>Grand Total</Text>
              <Text style={styles.grandValue}>Rs {paiseToRs(payload.totalPaise)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.declarationsBox}>
          <Text style={styles.declarationsTitle}>DECLARATION</Text>
          <Text>
            Certified that the particulars given above are true and correct, and the
            amount indicated represents the price actually charged. All disputes are
            subject to Chennai jurisdiction. Goods once sold are subject to the
            published returns policy at aneira.co/returns. BIS hallmarking applied
            per HUID. E. &amp; O. E.
          </Text>
        </View>

        <View style={styles.signRow}>
          <View style={styles.signBlock}>
            <View style={styles.signLine} />
            <Text style={styles.signLabel}>FOR {seller.legalName.toUpperCase()}</Text>
            <Text style={styles.signLabel}>AUTHORISED SIGNATORY</Text>
          </View>
        </View>

        <Text style={styles.footerNote} fixed>
          {seller.legalName} · GSTIN {seller.gstin} · {seller.city} · This is a
          computer-generated invoice; no signature required where digitally signed.
        </Text>
      </Page>
    </Document>
  );
}

/**
 * Render the invoice to a Buffer ready to upload + attach to email.
 * Note: `renderToBuffer` returns a Buffer in Node; the type imports
 * stay correct via @react-pdf/renderer's published typings.
 */
export async function renderInvoicePdf(payload: InvoicePayload): Promise<Buffer> {
  const doc = <InvoiceDocument payload={payload} />;
  return renderToBuffer(doc);
}
