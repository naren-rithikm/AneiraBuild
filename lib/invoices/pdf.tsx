/**
 * Render an `InvoicePayload` to a PDF buffer.
 *
 * Uses `@react-pdf/renderer` — pure JS, no headless Chrome. Layout
 * reproduces the LTM Tax Invoice design: navy header band carrying
 * the Aneira wordmark + GSTIN + BIS hallmark, three-column meta row
 * (buyer / title / bill-meta), a 10-column items table styled like
 * the printed bill, a faded brand watermark behind the table, a
 * right-aligned totals box, a payment-methods strip, "for customer /
 * for ANEIRA" signature lines, and a navy footer band carrying the
 * address + social handles + customer-care number.
 *
 * CGST Rule 46 compliance: every required field still renders — GSTIN,
 * sequential number, date, buyer block, place of supply, HSN, line
 * description + qty + value, taxable value, CGST/SGST or IGST split,
 * reverse charge flag, amount in words.
 *
 * Brand: wordmark is rendered in Helvetica-BoldOblique at large size
 * as an approximation of the brand's italic display face. A real
 * script font (Cormorant Italic) or a logo image can be swapped in
 * later by registering with Font.register without changing this file's
 * structure.
 */

import 'server-only';
/* eslint-disable jsx-a11y/alt-text -- `Image` here is @react-pdf/renderer's
   PDF primitive, not an HTML <img>; it has no `alt` prop. */
// Explicit React import — Vitest's transform doesn't inject the
// automatic JSX runtime, so direct test imports of this module would
// throw "React is not defined". Next.js doesn't need this but the
// PDF test runner does.
import * as React from 'react';
import {
  Document,
  Page,
  Text,
  View,
  Image,
  Svg,
  Path,
  StyleSheet,
  renderToBuffer,
} from '@react-pdf/renderer';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import type { InvoicePayload, InvoiceLine } from './types';

// ── Logos ──────────────────────────────────────────────────────
// Loaded once at module init from public/. The light variant
// (cream-on-navy ink) goes behind the items table as a faded
// watermark; the white variant lives in the navy header band.
// Falls back to null when the files are missing so dev builds
// without the extraction still render (with text wordmark).
function loadLogo(file: string): Buffer | null {
  const p = join(process.cwd(), 'public', file);
  if (!existsSync(p)) return null;
  try {
    return readFileSync(p);
  } catch {
    return null;
  }
}
const LOGO_WHITE = loadLogo('aneira-logo-white.png');
const LOGO_DARK = loadLogo('aneira-logo.png');
const BIS_HALLMARK = loadLogo('bis-hallmark.png');

// ── Money helpers ──────────────────────────────────────────────────
const inrFmt = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
function paiseToRs(paise: number): string {
  return inrFmt.format(paise / 100);
}
function paiseToRsInt(paise: number): string {
  return new Intl.NumberFormat('en-IN').format(Math.round(paise / 100));
}

// ── Palette (matches the brand: cream / navy / gold) ───────────────
const COLOR = {
  navy: '#334F65',
  navyDeep: '#1F3245',
  gold: '#C9A961',
  goldSoft: '#E2C883',
  cream: '#FAF7F2',
  ink: '#1A1A1A',
  line: '#D8D2C5',
  lineSoft: '#EFE9DD',
  muted: '#6B6B6B',
  panel: '#F4EFE3',
};

const styles = StyleSheet.create({
  page: {
    backgroundColor: '#FFFFFF',
    color: COLOR.ink,
    fontSize: 9,
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
    fontFamily: 'Helvetica',
  },
  // ── HEADER BAND ──────────────────────────────────────────────
  headerBand: {
    backgroundColor: COLOR.navy,
    color: COLOR.cream,
    paddingTop: 16,
    paddingBottom: 18,
    paddingHorizontal: 28,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerGstinCol: { width: '28%' },
  headerCenterCol: { width: '44%', alignItems: 'center' },
  headerHallmarkCol: { width: '28%', alignItems: 'flex-end' },
  gstinKey: {
    color: COLOR.cream,
    fontSize: 9,
    letterSpacing: 0.6,
    fontFamily: 'Helvetica-Bold',
  },
  gstinValue: {
    color: COLOR.cream,
    fontSize: 11,
    marginTop: 3,
    letterSpacing: 0.4,
    fontFamily: 'Helvetica-Bold',
  },
  brandWordmark: {
    fontFamily: 'Helvetica-BoldOblique',
    fontSize: 38,
    color: COLOR.cream,
    letterSpacing: 0.5,
    lineHeight: 1,
  },
  // Real logo PNG dimensions: 400×183 (aspect-ratio ≈ 2.19). Render
  // at 180pt wide so the header keeps the visual weight of the LTM
  // bill without overpowering the GSTIN block on the left.
  brandLogoImg: {
    width: 180,
    height: 82,
  },
  brandTagline: {
    color: COLOR.cream,
    fontSize: 9,
    letterSpacing: 2.4,
    marginTop: 6,
  },
  // Note: Helvetica-Oblique is itself the italic face — setting
  // fontStyle:italic alongside makes the @react-pdf resolver look for
  // an "italic of italic" and throw. Specify only the family.
  brandTaglineBy: {
    fontFamily: 'Helvetica-Oblique',
    letterSpacing: 0.2,
  },
  // BIS hallmark PNG dimensions: 500×353 (aspect ≈ 1.42). Rendered at
  // 64×45 pt — enough to be recognisable + not crowd the GSTIN block.
  // The image already has a white background-less triangle; placing
  // it directly on the navy header band reads cleanly.
  bisImg: {
    width: 64,
    height: 45,
  },
  bisBadge: {
    borderColor: COLOR.cream,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: 'center',
    minWidth: 64,
  },
  bisTriangle: {
    color: COLOR.cream,
    fontSize: 14,
    lineHeight: 1,
    fontFamily: 'Helvetica-Bold',
  },
  bisLabel: {
    color: COLOR.cream,
    fontSize: 7,
    letterSpacing: 1.4,
    marginTop: 2,
    fontFamily: 'Helvetica-Bold',
  },

  // ── BODY PADDING ────────────────────────────────────────────
  body: {
    paddingTop: 18,
    paddingBottom: 14,
    paddingHorizontal: 28,
  },

  // ── BUYER + TITLE + META TRI-COL ─────────────────────────────
  triRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  buyerCol: { width: '34%' },
  titleCol: { width: '32%', alignItems: 'center', justifyContent: 'flex-start' },
  metaCol: { width: '34%', alignItems: 'flex-end' },
  buyerLine: { fontSize: 9.5, lineHeight: 1.4 },
  invoiceTitle: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    color: COLOR.ink,
    letterSpacing: 0.6,
    textAlign: 'center',
    marginBottom: 4,
  },
  barcodePlaceholder: {
    backgroundColor: COLOR.ink,
    color: '#FFFFFF',
    paddingHorizontal: 6,
    paddingVertical: 3,
    fontSize: 8,
    letterSpacing: 4,
    fontFamily: 'Helvetica-Bold',
    marginTop: 8,
  },
  metaKey: {
    color: COLOR.ink,
    fontFamily: 'Helvetica-Bold',
    fontSize: 9.5,
  },
  metaValue: { fontSize: 9.5 },
  metaRow: { fontSize: 9.5, lineHeight: 1.5 },

  // ── ITEMS TABLE ──────────────────────────────────────────────
  tableWrap: {
    borderTopColor: COLOR.ink,
    borderTopWidth: 1,
    borderBottomColor: COLOR.ink,
    borderBottomWidth: 1,
    minHeight: 220,
    position: 'relative',
  },
  watermark: {
    position: 'absolute',
    top: '32%',
    left: 0,
    right: 0,
    textAlign: 'center',
    fontFamily: 'Helvetica-BoldOblique',
    fontSize: 110,
    color: COLOR.gold,
    opacity: 0.08,
    letterSpacing: 1,
  },
  // Image-based watermark — faded brand logo behind the items table.
  // Centred via flex on its wrapper; width chosen so the wordmark
  // dominates the cell without crowding the rows.
  watermarkImgWrap: {
    position: 'absolute',
    top: 0, bottom: 0, left: 0, right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  watermarkImg: {
    width: 380,
    height: 174,
    opacity: 0.07,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    borderBottomColor: COLOR.ink,
    borderBottomWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  tableHeaderCell: {
    color: COLOR.ink,
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  // Column widths — total 100. Matches the LTM design's table.
  colSL:     { width: '4%',  textAlign: 'left',  paddingLeft: 4 },
  colDesc:   { width: '28%', textAlign: 'left',  paddingLeft: 4 },
  colHsn:    { width: '7%' },
  colPurity: { width: '9%' },
  colGrWt:   { width: '8%' },
  colNetWt:  { width: '8%' },
  colVA:     { width: '6%' },
  colVAddn:  { width: '9%',  textAlign: 'right', paddingRight: 4 },
  colStCh:   { width: '8%',  textAlign: 'right', paddingRight: 4 },
  colAmount: { width: '13%', textAlign: 'right', paddingRight: 6 },

  tableRow: {
    flexDirection: 'row',
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  tableCell: { fontSize: 9, color: COLOR.ink },
  cellGmsSuffix: { fontSize: 6, color: COLOR.muted },

  rowMainText: { fontSize: 9.5, fontFamily: 'Helvetica-Bold' },
  rowSubText: { fontSize: 7.5, color: COLOR.muted, marginTop: 2, lineHeight: 1.4 },

  tableTotalRow: {
    flexDirection: 'row',
    borderTopColor: COLOR.ink,
    borderTopWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 2,
  },

  // ── TOTALS + PAYMENT NOTES ───────────────────────────────────
  totalsRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  totalsLeftCol: { width: '50%', paddingRight: 12 },
  totalsRightCol: { width: '50%', paddingLeft: 12 },
  paymentNoteLine: {
    fontSize: 10,
    marginBottom: 2,
    color: COLOR.ink,
  },
  paymentNoteStrong: {
    fontFamily: 'Helvetica-Bold',
  },

  totalsLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  totalsLineKey: { fontSize: 9.5, color: COLOR.ink, fontFamily: 'Helvetica-Bold' },
  totalsLineVal: { fontSize: 9.5, color: COLOR.ink },

  totalsNetLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 6,
    marginTop: 4,
    borderTopColor: COLOR.ink,
    borderTopWidth: 1,
  },
  totalsNetKey: { fontSize: 11, color: COLOR.navy, fontFamily: 'Helvetica-Bold' },
  totalsNetVal: { fontSize: 11, color: COLOR.navy, fontFamily: 'Helvetica-Bold' },

  wordsBox: {
    marginTop: 10,
    paddingTop: 6,
    paddingBottom: 6,
  },
  wordsKey: {
    fontSize: 7,
    color: COLOR.muted,
    letterSpacing: 1.2,
    fontFamily: 'Helvetica-Bold',
  },
  wordsValue: { fontSize: 9.5, marginTop: 2 },

  // ── PAYMENT METHODS STRIP ────────────────────────────────────
  payRule: {
    height: 1,
    backgroundColor: COLOR.ink,
    marginTop: 10,
    marginBottom: 4,
    opacity: 0.6,
  },
  payHeaderRow: {
    flexDirection: 'row',
    paddingVertical: 4,
  },
  payValueRow: {
    flexDirection: 'row',
    paddingVertical: 2,
  },
  payHeaderCell: {
    color: COLOR.muted,
    fontSize: 8,
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  payValueCell: {
    color: COLOR.ink,
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
  },
  payCol: { width: '11.11%' }, // 9 columns

  // ── SIGNATURES ───────────────────────────────────────────────
  signRow: {
    flexDirection: 'row',
    marginTop: 14,
  },
  signLeft: { width: '50%' },
  signRight: { width: '50%', alignItems: 'flex-end' },
  signLabel: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: COLOR.ink,
    paddingTop: 6,
  },

  // ── DECLARATION ──────────────────────────────────────────────
  declaration: {
    fontSize: 7.5,
    color: COLOR.muted,
    lineHeight: 1.5,
    marginTop: 10,
  },

  // ── FOOTER BAND ──────────────────────────────────────────────
  footerBand: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLOR.navy,
    paddingTop: 18,
    paddingBottom: 16,
    paddingHorizontal: 32,
  },
  // Thin gold rule along the top edge of the footer for separation.
  footerGoldRule: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: COLOR.gold,
  },
  // Center brand wordmark — small white logo as the visual anchor.
  footerBrandWrap: {
    alignItems: 'center',
    marginBottom: 12,
  },
  footerBrandImg: {
    width: 95,
    height: 43,
  },
  footerInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  footerCol: {
    width: '33.33%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  footerColCenter: { justifyContent: 'center' },
  footerColRight: { justifyContent: 'flex-end' },
  footerIconBox: {
    width: 14,
    height: 14,
    marginTop: 1,
  },
  footerText: {
    color: COLOR.cream,
    fontSize: 8.5,
    lineHeight: 1.55,
    letterSpacing: 0.2,
  },
  footerHandleStrong: {
    color: COLOR.cream,
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  footerPhoneLabel: {
    color: COLOR.goldSoft,
    fontSize: 7.5,
    letterSpacing: 1.2,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 2,
  },
  footerPhone: {
    color: COLOR.cream,
    fontSize: 14,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.4,
  },
  footerLine: {
    height: 1,
    backgroundColor: COLOR.cream,
    opacity: 0.2,
    marginTop: 12,
    marginBottom: 6,
  },
  footerDisclaimer: {
    textAlign: 'center',
    color: COLOR.cream,
    opacity: 0.7,
    fontSize: 7,
    letterSpacing: 1.4,
    fontFamily: 'Helvetica-Bold',
  },

  // Leave bottom space for the absolute footer band.
  bottomSpacer: { height: 140 },
});

// ── Small inline SVG icons for the footer ─────────────────────
const ICON_VIEWBOX = '0 0 24 24';
const CREAM = '#FAF7F2';
const GOLD = '#C9A961';

function PinIcon() {
  return (
    <Svg style={styles.footerIconBox} viewBox={ICON_VIEWBOX}>
      <Path
        d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"
        fill={GOLD}
      />
    </Svg>
  );
}

function InstagramIcon() {
  return (
    <Svg style={styles.footerIconBox} viewBox={ICON_VIEWBOX}>
      <Path
        d="M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm5 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 2.25a2.25 2.25 0 1 1 0 4.5 2.25 2.25 0 0 1 0-4.5zM18 5.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"
        fill={GOLD}
      />
    </Svg>
  );
}

function WhatsAppIcon() {
  return (
    <Svg style={styles.footerIconBox} viewBox={ICON_VIEWBOX}>
      <Path
        d="M20 4A10 10 0 0 0 4.6 17l-1.6 5 5.1-1.5A10 10 0 1 0 20 4zm-4.1 14.2c-.6 0-2.4-.2-5-2.8-2.6-2.6-3-4.4-3-5 0-.7.4-1 .8-1.4l.7-.3c.2 0 .4 0 .5.2.2.3 1 2 1.1 2.1 0 .2 0 .3-.1.5 0 .1-.3.4-.4.6-.2.2-.3.3-.2.5.2.2.7 1.2 1.6 2 1.2 1 2.2 1.3 2.5 1.5.2 0 .3 0 .4-.2.2-.2.7-.8.9-1.1.1-.2.3-.2.5-.1.2 0 1.7.8 2 1 .3.1.4.2.5.4.1.4-.1 1.4-.7 1.9-.5.5-1.5 1-2.1 1z"
        fill={GOLD}
      />
    </Svg>
  );
}

// ── Brand wordmark — uses the real PNG logo when available, falls
// back to a text approximation so dev builds without the extraction
// still render.
function BrandWordmark() {
  return (
    <View style={{ alignItems: 'center' }}>
      {LOGO_WHITE ? (
        <Image
          src={{ data: LOGO_WHITE, format: 'png' }}
          style={styles.brandLogoImg}
        />
      ) : (
        <Text style={styles.brandWordmark}>Aneira</Text>
      )}
      <Text style={styles.brandTagline}>
        <Text style={styles.brandTaglineBy}>by</Text>
        {'  '}LALITHA THANGA MAALIGAI
      </Text>
    </View>
  );
}

function BisBadge() {
  if (BIS_HALLMARK) {
    return (
      <Image
        src={{ data: BIS_HALLMARK, format: 'png' }}
        style={styles.bisImg}
      />
    );
  }
  // Fallback: text badge if the PNG never landed in public/.
  return (
    <View style={styles.bisBadge}>
      <Text style={styles.bisTriangle}>{'△'}</Text>
      <Text style={styles.bisLabel}>BIS{'\n'}HALLMARK</Text>
    </View>
  );
}

// ── Helpers ────────────────────────────────────────────────────
function fmtGrams(g: number, places = 3): string {
  if (!g) return '';
  return g.toFixed(places);
}
function fmtRupees(paise: number): string {
  if (!paise) return '';
  return paiseToRs(paise);
}
function lineSubDescription(line: InvoiceLine): string[] {
  const subs: string[] = [];
  if (line.metalRatePerGramPaise > 0) {
    subs.push(`Rate: ${paiseToRsInt(line.metalRatePerGramPaise)}`);
  }
  if (line.stoneAmountPaise > 0) {
    const carat = line.stoneCarat > 0 ? `Ct/Gm: ${line.stoneCarat}` : '';
    subs.push(
      `STONE  Pcs: ${line.quantity}  ${carat}  V: ${paiseToRsInt(line.stoneAmountPaise)}`.trim()
    );
  }
  if (line.makingChargePaise > 0) {
    subs.push(`Making: ${paiseToRsInt(line.makingChargePaise)}`);
  }
  return subs;
}

function LineRow({ line, sl }: { line: InvoiceLine; sl: number }) {
  const subs = lineSubDescription(line);
  return (
    <View style={styles.tableRow}>
      <Text style={[styles.tableCell, styles.colSL, styles.rowMainText]}>{sl}</Text>
      <View style={styles.colDesc}>
        <Text style={styles.rowMainText}>{line.productTitle.toUpperCase()}</Text>
        {subs.length > 0 && (
          <Text style={styles.rowSubText}>{subs.join('   ')}</Text>
        )}
      </View>
      <Text style={[styles.tableCell, styles.colHsn, { textAlign: 'center' }]}>
        {line.hsn}
      </Text>
      <Text style={[styles.tableCell, styles.colPurity, { textAlign: 'center' }]}>
        {line.purity || '—'}
      </Text>
      <Text style={[styles.tableCell, styles.colGrWt, { textAlign: 'center' }]}>
        {fmtGrams(line.grossWeightGrams) || '—'}
      </Text>
      <Text style={[styles.tableCell, styles.colNetWt, { textAlign: 'center' }]}>
        {fmtGrams(line.metalWeightGrams) || '—'}
      </Text>
      <Text style={[styles.tableCell, styles.colVA, { textAlign: 'center' }]}>
        {line.valueAdditionGrams ? fmtGrams(line.valueAdditionGrams) : ''}
      </Text>
      <Text style={[styles.tableCell, styles.colVAddn]}>
        {fmtRupees(line.makingChargePaise)}
      </Text>
      <Text style={[styles.tableCell, styles.colStCh]}>
        {fmtRupees(line.stoneAmountPaise)}
      </Text>
      <Text style={[styles.tableCell, styles.colAmount, styles.rowMainText]}>
        {paiseToRs(line.taxableValuePaise)}
      </Text>
    </View>
  );
}

export function InvoiceDocument({ payload }: { payload: InvoicePayload }): ReactElement {
  const { seller, buyer, lines, tax } = payload;

  // Totals: sum gross + net for the totals row.
  const sumGross = lines.reduce((s, l) => s + l.grossWeightGrams, 0);
  const sumNet = lines.reduce((s, l) => s + l.metalWeightGrams, 0);
  const sumVAddn = lines.reduce((s, l) => s + l.makingChargePaise, 0);
  const sumStCh = lines.reduce((s, l) => s + l.stoneAmountPaise, 0);

  const taxLines =
    tax.kind === 'intra-state'
      ? [
          { key: `CGST@${tax.cgstRatePercent}%:`, val: paiseToRs(tax.cgstPaise) },
          { key: `SGST@${tax.sgstRatePercent}%:`, val: paiseToRs(tax.sgstPaise) },
        ]
      : [
          { key: `IGST@${tax.igstRatePercent}%:`, val: paiseToRs(tax.igstPaise) },
        ];

  return (
    <Document
      title={`Tax Invoice ${payload.invoiceNumber}`}
      author={seller.legalName}
      subject={`Tax Invoice for order ${payload.orderName}`}
      creator="Aneira"
      producer="Aneira"
    >
      <Page size="A4" style={styles.page}>
        {/* ── HEADER BAND ───────────────────────────────────────── */}
        <View style={styles.headerBand}>
          <View style={styles.headerGstinCol}>
            <Text style={styles.gstinKey}>GSTIN:</Text>
            <Text style={styles.gstinValue}>{seller.gstin}</Text>
          </View>
          <View style={styles.headerCenterCol}>
            <BrandWordmark />
          </View>
          <View style={styles.headerHallmarkCol}>
            <BisBadge />
          </View>
        </View>

        {/* ── BODY ─────────────────────────────────────────────── */}
        <View style={styles.body}>
          {/* Buyer / Title / Bill meta */}
          <View style={styles.triRow}>
            <View style={styles.buyerCol}>
              <Text style={styles.buyerLine}>{buyer.name}</Text>
              <Text style={styles.buyerLine}>{buyer.shipAddressLine1}</Text>
              {buyer.shipAddressLine2 && (
                <Text style={styles.buyerLine}>{buyer.shipAddressLine2}</Text>
              )}
              <Text style={styles.buyerLine}>
                {buyer.shipCity}-{buyer.shipPin}
              </Text>
              {buyer.phone && (
                <Text style={styles.buyerLine}>MOBILE: {buyer.phone}</Text>
              )}
            </View>
            <View style={styles.titleCol}>
              <Text style={styles.invoiceTitle}>TAX INVOICE</Text>
              <Text style={styles.barcodePlaceholder}>
                {payload.invoiceNumber}
              </Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={styles.metaRow}>
                <Text style={styles.metaKey}>Bill No: </Text>
                {payload.invoiceNumber}
              </Text>
              <Text style={styles.metaRow}>
                <Text style={styles.metaKey}>Date: </Text>
                {payload.invoiceDate}
              </Text>
              <Text style={styles.metaRow}>
                <Text style={styles.metaKey}>Order: </Text>
                {payload.orderName}
              </Text>
              <Text style={styles.metaRow}>
                <Text style={styles.metaKey}>State: </Text>
                {payload.placeOfSupply.toUpperCase()} ({payload.placeOfSupplyCode})
              </Text>
              <Text style={styles.metaRow}>
                <Text style={styles.metaKey}>Place of supply: </Text>
                Delivered at {buyer.shipCity}
              </Text>
              <Text style={styles.metaRow}>
                <Text style={styles.metaKey}>Reverse Charge: </Text>
                {payload.reverseCharge ? 'Yes' : 'No'}
              </Text>
            </View>
          </View>

          {/* ── ITEMS TABLE ──────────────────────────────────── */}
          <View style={styles.tableWrap}>
            {LOGO_DARK ? (
              <View style={styles.watermarkImgWrap} fixed>
                <Image
                  src={{ data: LOGO_DARK, format: 'png' }}
                  style={styles.watermarkImg}
                />
              </View>
            ) : (
              <Text style={styles.watermark} fixed>Aneira</Text>
            )}
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.tableHeaderCell, styles.colSL]}>SL</Text>
              <Text style={[styles.tableHeaderCell, styles.colDesc]}>
                Description
              </Text>
              <Text style={[styles.tableHeaderCell, styles.colHsn]}>HSN</Text>
              <Text style={[styles.tableHeaderCell, styles.colPurity]}>
                Purity
              </Text>
              <Text style={[styles.tableHeaderCell, styles.colGrWt]}>
                Gr. Wt
                {'\n'}
                <Text style={styles.cellGmsSuffix}>Gms</Text>
              </Text>
              <Text style={[styles.tableHeaderCell, styles.colNetWt]}>
                Net Wt
                {'\n'}
                <Text style={styles.cellGmsSuffix}>Gms</Text>
              </Text>
              <Text style={[styles.tableHeaderCell, styles.colVA]}>
                V.A
                {'\n'}
                <Text style={styles.cellGmsSuffix}>Gms</Text>
              </Text>
              <Text style={[styles.tableHeaderCell, styles.colVAddn]}>
                V.Addn
              </Text>
              <Text style={[styles.tableHeaderCell, styles.colStCh]}>
                St.Chgs
              </Text>
              <Text style={[styles.tableHeaderCell, styles.colAmount]}>
                Amount
              </Text>
            </View>

            {lines.map((l, i) => (
              <LineRow key={i} line={l} sl={i + 1} />
            ))}

            {/* Total row inside the table — sums weights + ₹ columns. */}
            <View style={styles.tableTotalRow}>
              <Text style={[styles.tableCell, styles.colSL]} />
              <Text style={[styles.tableCell, styles.colDesc, styles.rowMainText]}>
                Total
              </Text>
              <Text style={[styles.tableCell, styles.colHsn]} />
              <Text style={[styles.tableCell, styles.colPurity]} />
              <Text
                style={[
                  styles.tableCell,
                  styles.colGrWt,
                  styles.rowMainText,
                  { textAlign: 'center' },
                ]}
              >
                {fmtGrams(sumGross)}
              </Text>
              <Text
                style={[
                  styles.tableCell,
                  styles.colNetWt,
                  styles.rowMainText,
                  { textAlign: 'center' },
                ]}
              >
                {fmtGrams(sumNet)}
              </Text>
              <Text style={[styles.tableCell, styles.colVA]} />
              <Text
                style={[
                  styles.tableCell,
                  styles.colVAddn,
                  styles.rowMainText,
                ]}
              >
                {fmtRupees(sumVAddn)}
              </Text>
              <Text
                style={[
                  styles.tableCell,
                  styles.colStCh,
                  styles.rowMainText,
                ]}
              >
                {fmtRupees(sumStCh)}
              </Text>
              <Text
                style={[
                  styles.tableCell,
                  styles.colAmount,
                  styles.rowMainText,
                ]}
              >
                {paiseToRs(payload.subtotalPaise)}
              </Text>
            </View>
          </View>

          {/* ── TOTALS + PAYMENT NOTE ───────────────────────── */}
          <View style={styles.totalsRow}>
            <View style={styles.totalsLeftCol}>
              <Text style={styles.paymentNoteLine}>
                <Text style={styles.paymentNoteStrong}>Cash Recd: </Text>
                {paiseToRs(payload.totalPaise)}
              </Text>
              <Text style={styles.paymentNoteLine}>
                <Text style={styles.paymentNoteStrong}>Balance: </Text>
                0.00
              </Text>
              <Text style={styles.paymentNoteLine}>
                <Text style={styles.paymentNoteStrong}>ITEM DELIVERED</Text>
              </Text>
              <View style={styles.wordsBox}>
                <Text style={styles.wordsKey}>AMOUNT IN WORDS</Text>
                <Text style={styles.wordsValue}>{payload.totalInWords}</Text>
              </View>
            </View>
            <View style={styles.totalsRightCol}>
              <View style={styles.totalsLine}>
                <Text style={styles.totalsLineKey}>Discount:</Text>
                <Text style={styles.totalsLineVal}>0.00</Text>
              </View>
              <View style={styles.totalsLine}>
                <Text style={styles.totalsLineKey}>GST Value:</Text>
                <Text style={styles.totalsLineVal}>
                  {paiseToRs(payload.subtotalPaise)}
                </Text>
              </View>
              {taxLines.map((t, i) => (
                <View key={i} style={styles.totalsLine}>
                  <Text style={styles.totalsLineKey}>{t.key}</Text>
                  <Text style={styles.totalsLineVal}>{t.val}</Text>
                </View>
              ))}
              {payload.shippingPaise > 0 && (
                <View style={styles.totalsLine}>
                  <Text style={styles.totalsLineKey}>Shipping:</Text>
                  <Text style={styles.totalsLineVal}>
                    {paiseToRs(payload.shippingPaise)}
                  </Text>
                </View>
              )}
              <View style={styles.totalsNetLine}>
                <Text style={styles.totalsNetKey}>Net Bill Value:</Text>
                <Text style={styles.totalsNetVal}>
                  {paiseToRs(payload.totalPaise)}
                </Text>
              </View>
              <View style={styles.totalsLine}>
                <Text style={styles.totalsLineKey}>Total Recd:</Text>
                <Text style={styles.totalsLineVal}>
                  {paiseToRs(payload.totalPaise)}
                </Text>
              </View>
            </View>
          </View>

          {/* ── PAYMENT METHODS STRIP ───────────────────────── */}
          <View style={styles.payRule} />
          <View style={styles.payHeaderRow}>
            {['Cash', 'Chq', 'CC/DC', 'RTGS/NEFT', 'Order', 'Chit', 'Balance', 'SR', 'Purchase'].map(
              (h) => (
                <Text key={h} style={[styles.payHeaderCell, styles.payCol]}>
                  {h}
                </Text>
              )
            )}
          </View>
          <View style={styles.payValueRow}>
            {[
              paiseToRsInt(payload.totalPaise), // Cash (online checkout = full received as cash equivalent)
              '',
              '',
              '',
              '',
              '',
              '0',
              '',
              '',
            ].map((v, i) => (
              <Text key={i} style={[styles.payValueCell, styles.payCol]}>
                {v}
              </Text>
            ))}
          </View>

          {/* ── SIGNATURES ──────────────────────────────────── */}
          <View style={styles.signRow}>
            <View style={styles.signLeft}>
              <Text style={styles.signLabel}>For Customer</Text>
            </View>
            <View style={styles.signRight}>
              <Text style={styles.signLabel}>For ANEIRA</Text>
            </View>
          </View>

          <Text style={styles.declaration}>
            Certified that the particulars given above are true and correct.
            All disputes are subject to Chennai jurisdiction. Goods once sold
            are subject to the published returns policy at aneira.co/returns.
            BIS hallmarking applied per HUID. E. &amp; O. E.
          </Text>

          <View style={styles.bottomSpacer} />
        </View>

        {/* ── FOOTER BAND (fixed bottom) ────────────────────── */}
        <View style={styles.footerBand} fixed>
          {/* Gold rule along the top edge for separation. */}
          <View style={styles.footerGoldRule} />

          {/* Centred brand mark — small white logo as visual anchor. */}
          {LOGO_WHITE && (
            <View style={styles.footerBrandWrap}>
              <Image
                src={{ data: LOGO_WHITE, format: 'png' }}
                style={styles.footerBrandImg}
              />
            </View>
          )}

          {/* Three-column info row: address / social / customer care. */}
          <View style={styles.footerInfoRow}>
            {/* Left — pin icon + address. */}
            <View style={styles.footerCol}>
              <PinIcon />
              <View>
                <Text style={styles.footerText}>
                  {seller.addressLine1}
                  {seller.addressLine2 ? `\n${seller.addressLine2}` : ''}
                  {`\n${seller.city} ${seller.pin}`}
                </Text>
                <Text style={styles.footerText}>www.aneira.co</Text>
              </View>
            </View>

            {/* Centre — Instagram handle. */}
            <View style={[styles.footerCol, styles.footerColCenter]}>
              <InstagramIcon />
              <View>
                <Text style={styles.footerHandleStrong}>@aneirabyltm</Text>
                <Text style={styles.footerText}>Follow our atelier</Text>
              </View>
            </View>

            {/* Right — WhatsApp + customer-care number. */}
            <View style={[styles.footerCol, styles.footerColRight]}>
              <WhatsAppIcon />
              <View>
                <Text style={styles.footerPhoneLabel}>CUSTOMER CARE</Text>
                <Text style={styles.footerPhone}>9962322883</Text>
              </View>
            </View>
          </View>

          {/* Bottom disclaimer line. */}
          <View style={styles.footerLine} />
          <Text style={styles.footerDisclaimer}>
            TAX INVOICE — ISSUED UNDER CGST RULE 46 · E. &amp; O. E.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

/**
 * Render the invoice to a Buffer ready to upload + attach to email.
 */
export async function renderInvoicePdf(payload: InvoicePayload): Promise<Buffer> {
  const doc = <InvoiceDocument payload={payload} />;
  return renderToBuffer(doc);
}
