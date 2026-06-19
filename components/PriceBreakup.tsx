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
}

function inr(n: number): string {
  // Lakh grouping (Indian formatting) — e.g. 1,23,456.
  return '₹' + n.toLocaleString('en-IN');
}

export default function PriceBreakup({ result }: PriceBreakupProps) {
  const [open, setOpen] = useState(false);

  if (!result.ok) return null;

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
