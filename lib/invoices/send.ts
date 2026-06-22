/**
 * Send the GST Tax Invoice PDF to the customer via Resend.
 *
 * No-ops if RESEND_API_KEY or EMAIL_FROM is unset (dev-friendly). On
 * any HTTP failure throws so the orchestrator can mark the invoice
 * row 'failed' + the operator can re-send via the repair script.
 *
 * The body is plain HTML — order summary + a direct link back to
 * /account/orders/<id> where the same PDF can be re-downloaded.
 * Attachment uses the rendered Buffer base64-encoded per Resend API.
 */

import 'server-only';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { buildFromHeader } from '@/lib/email/from';
import type { InvoicePayload } from './types';

const inrFmt = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function paiseToRs(paise: number): string {
  return inrFmt.format(paise / 100);
}

function buildHtml(payload: InvoicePayload, downloadLink: string): string {
  const itemsRows = payload.lines
    .map((l) => {
      const desc = [l.productTitle, l.sku ? ` <span style="color:#6B6B6B">SKU ${l.sku}</span>` : '']
        .join('');
      return `<tr>
        <td style="padding:8px 10px;border-bottom:1px solid #EFE9DD">${desc}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #EFE9DD;text-align:right">Rs ${paiseToRs(l.taxableValuePaise)}</td>
      </tr>`;
    })
    .join('');

  const taxRows =
    payload.tax.kind === 'intra-state'
      ? `<tr><td>CGST ${payload.tax.cgstRatePercent}%</td><td style="text-align:right">Rs ${paiseToRs(payload.tax.cgstPaise)}</td></tr>
         <tr><td>SGST ${payload.tax.sgstRatePercent}%</td><td style="text-align:right">Rs ${paiseToRs(payload.tax.sgstPaise)}</td></tr>`
      : `<tr><td>IGST ${payload.tax.igstRatePercent}%</td><td style="text-align:right">Rs ${paiseToRs(payload.tax.igstPaise)}</td></tr>`;

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAF7F2;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#1A1A1A">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2">
    <tr><td align="center" style="padding:32px 16px">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#FFFFFF;border:1px solid #EFE9DD">
        <tr><td style="padding:32px 32px 16px">
          <div style="letter-spacing:4px;font-size:11px;color:#334F65;font-weight:700">ANEIRA</div>
          <h1 style="font-size:22px;font-weight:400;margin:18px 0 4px;color:#1A1A1A">Your Tax Invoice is attached.</h1>
          <p style="color:#6B6B6B;font-size:14px;line-height:1.55;margin:8px 0 0">
            Thank you for your purchase, ${payload.buyer.name}. Order ${payload.orderName} —
            paid and processing. Invoice ${payload.invoiceNumber} is attached to this email,
            and you can re-download it any time from your account.
          </p>
        </td></tr>

        <tr><td style="padding:0 32px 16px">
          <table width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;border:1px solid #EFE9DD">
            <tr style="background:#FAF7F2">
              <td style="padding:8px 10px;font-weight:600">Item</td>
              <td style="padding:8px 10px;font-weight:600;text-align:right">Taxable</td>
            </tr>
            ${itemsRows}
            <tr><td style="padding:8px 10px;color:#6B6B6B">Subtotal</td>
                <td style="padding:8px 10px;text-align:right">Rs ${paiseToRs(payload.subtotalPaise)}</td></tr>
            ${taxRows.replace(/<td>/g, '<td style="padding:8px 10px;color:#6B6B6B">')}
            ${
              payload.shippingPaise
                ? `<tr><td style="padding:8px 10px;color:#6B6B6B">Shipping</td>
                       <td style="padding:8px 10px;text-align:right">Rs ${paiseToRs(payload.shippingPaise)}</td></tr>`
                : ''
            }
            <tr style="background:#FAF7F2">
              <td style="padding:10px;font-weight:700;color:#334F65">Grand total</td>
              <td style="padding:10px;text-align:right;font-weight:700;color:#334F65">Rs ${paiseToRs(payload.totalPaise)}</td>
            </tr>
          </table>
        </td></tr>

        <tr><td style="padding:8px 32px 32px">
          <a href="${downloadLink}" style="display:inline-block;padding:12px 22px;background:#334F65;color:#FAF7F2;text-decoration:none;letter-spacing:2px;font-size:11px;font-weight:600">
            DOWNLOAD INVOICE
          </a>
          <p style="margin:20px 0 0;font-size:11px;color:#6B6B6B;line-height:1.6">
            This is a GST Tax Invoice under CGST Rule 46. For questions about your order or
            invoice, reply to this email — we read every reply.
            <br/><br/>
            — The Aneira atelier
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export async function sendInvoiceEmail(
  payload: InvoicePayload,
  pdf: Buffer,
  downloadLink: string
): Promise<void> {
  const from = buildFromHeader();
  if (!env.RESEND_API_KEY || !from) {
    logger.info(
      { orderId: payload.orderId },
      'invoices: Resend not configured, skipping email'
    );
    return;
  }
  const filename = `${payload.invoiceNumber.replace(/[\/\\]/g, '-')}.pdf`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: payload.buyer.email,
      subject: `Aneira Tax Invoice ${payload.invoiceNumber} for order ${payload.orderName}`,
      html: buildHtml(payload, downloadLink),
      attachments: [
        {
          filename,
          content: pdf.toString('base64'),
        },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend ${res.status}: ${body.slice(0, 200)}`);
  }
}
