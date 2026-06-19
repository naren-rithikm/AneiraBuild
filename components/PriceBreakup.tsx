'use client';

import { useState } from 'react';
import type { BreakupResult } from '@/lib/pricing/breakup';

/**
 * Price breakup table on the PDP. Renders the GRT-style 6-column
 * layout (Component / Rate / Weight / Value / Discount / Final Value)
 * with two rolled-up totals — pre-discount and post-discount — plus
 * GST + Grand Total in both columns.
 *
 * The data is computed server-side via `computeBreakup` in the route
 * handler and passed in as `result`. When `result.ok === false` the
 * component renders nothing (the PDP keeps its existing price block).
 *
 * Voice: explicitly NOT the loud "MRP-cut-by-20%" jewellery store
 * banner. The discount column matches Indian retail convention (the
 * customer expects to see it) without shouting urgency. Same restraint
 * as the rest of Aneira's UI.
 */

export interface PriceBreakupProps {
  result: BreakupResult;
  /** Render a diagnostic placeholder when `result.ok === false`. Useful
   * in dev / on the Vercel preview so the operator knows WHY the table
   * isn't showing. Default false (silent in prod). */
  showDiagnostic?: boolean;
}

const SKIP_REASON_HINT: Record<string, string> = {
  missing_metal_type:
    "Set the product's `metal_type` metafield (values: gold_22k, gold_18k, gold_14k, silver_925, platinum, rose_gold).",
  invalid_metal_type:
    "The `metal_type` metafield value doesn't match an allowed option (gold_22k / gold_18k / gold_14k / silver_925 / platinum / rose_gold).",
  missing_weight:
    "Set the product's `metal_weight_grams` metafield to a positive decimal.",
  rate_not_set:
    'The `metal_rates` metaobject is missing the rate for this metal type, OR the `current-rates` entry doesn\'t exist in Shopify Admin yet. Verify the entry exists and each rate field has Storefront API access enabled.',
  missing_making_type:
    "Set the product's `making_type` metafield to `percent`, `flat_per_gram`, or `flat_per_piece`.",
  invalid_making_type:
    'The `making_type` metafield must be `percent`, `flat_per_gram`, or `flat_per_piece`.',
  missing_making_value:
    "Set the product's `making_value` metafield to a non-negative decimal.",
};

function inr(n: number): string {
  // Lakh grouping (Indian formatting) — e.g. 1,23,456.
  return '₹' + n.toLocaleString('en-IN');
}

export default function PriceBreakup({
  result,
  showDiagnostic = false,
}: PriceBreakupProps) {
  const [open, setOpen] = useState(false);

  if (!result.ok) {
    if (!showDiagnostic) return null;
    return (
      <section className="price-breakup" aria-labelledby="price-breakup-heading">
        <div className="price-breakup-head">
          <h3 id="price-breakup-heading">Price Breakup</h3>
        </div>
        <div
          className="price-breakup-diagnostic"
          role="status"
          style={{
            marginTop: 12,
            padding: 14,
            border: '1px dashed rgba(15, 26, 44, 0.2)',
            borderRadius: 4,
            background: 'rgba(220, 196, 110, 0.08)',
            fontSize: 13,
            lineHeight: 1.55,
          }}
        >
          <strong style={{ display: 'block', marginBottom: 6 }}>
            Breakdown is hidden — setup pending.
          </strong>
          <span style={{ color: 'var(--muted, #6B6B6B)' }}>
            Skip reason: <code>{result.skipReason}</code>
            <br />
            {SKIP_REASON_HINT[result.skipReason] ?? 'Check the operator runbook for the metafield setup.'}
          </span>
        </div>
      </section>
    );
  }

  const { lines, totals } = result;
  const hasAnyDiscount = totals.totalDiscount > 0;

  return (
    <section className="price-breakup" aria-labelledby="price-breakup-heading">
      <div className="price-breakup-head">
        <h3 id="price-breakup-heading">Price Breakup</h3>
        <button
          type="button"
          className="price-breakup-toggle"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="price-breakup-table"
        >
          {open ? 'View less' : 'View breakdown'}
        </button>
      </div>

      {open && (
        <div id="price-breakup-table" className="price-breakup-table-wrap">
          <table className="price-breakup-table">
            <thead>
              <tr>
                <th scope="col" className="pb-col-component">Component</th>
                <th scope="col" className="pb-col-num">Rate</th>
                <th scope="col" className="pb-col-num">Weight</th>
                <th scope="col" className="pb-col-num">Value</th>
                <th scope="col" className="pb-col-num">Discount</th>
                <th scope="col" className="pb-col-num">Final Value</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={`${l.category}-${i}`} className={`pb-line pb-line--${l.category}`}>
                  <td>{l.label}</td>
                  <td className="pb-col-num">{l.rate !== null ? l.rate.toLocaleString('en-IN') : '—'}</td>
                  <td className="pb-col-num">{l.weight !== null ? l.weight : '—'}</td>
                  <td className="pb-col-num">{inr(l.value)}</td>
                  <td className="pb-col-num">{l.discount > 0 ? inr(l.discount) : '—'}</td>
                  <td className="pb-col-num">{inr(l.finalValue)}</td>
                </tr>
              ))}

              {/* Total (pre-GST) */}
              <tr className="pb-line pb-line--total">
                <td colSpan={3}><strong>Total</strong></td>
                <td className="pb-col-num"><strong>{inr(totals.subtotalValue)}</strong></td>
                <td className="pb-col-num">
                  {hasAnyDiscount ? <strong>{inr(totals.totalDiscount)}</strong> : '—'}
                </td>
                <td className="pb-col-num"><strong>{inr(totals.subtotalFinalValue)}</strong></td>
              </tr>

              {/* GST */}
              <tr className="pb-line pb-line--gst">
                <td colSpan={3}>GST ({totals.gstPct}%)</td>
                <td className="pb-col-num">{inr(totals.gstValue)}</td>
                <td className="pb-col-num">—</td>
                <td className="pb-col-num">{inr(totals.gstFinalValue)}</td>
              </tr>

              {/* Grand Total */}
              <tr className="pb-line pb-line--grand">
                <td colSpan={3}><strong>Grand Total</strong></td>
                <td className="pb-col-num">
                  <strong>{inr(totals.grandTotalValue)}</strong>
                </td>
                <td className="pb-col-num">—</td>
                <td className="pb-col-num">
                  <strong>{inr(totals.grandTotalFinalValue)}</strong>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="price-breakup-foot">
            Metal rate updated daily; today&rsquo;s rate is reflected above.
            The Grand Total is the exact amount you&rsquo;ll be charged at checkout.
          </p>
        </div>
      )}
    </section>
  );
}
