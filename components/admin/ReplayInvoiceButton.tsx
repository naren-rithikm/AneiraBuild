'use client';

import { useState } from 'react';

/**
 * Admin → Invoices → Replay button.
 *
 * Fires POST /api/admin/invoices/replay/<orderId>. The route reads
 * the stored webhook payload, re-runs the render → upload → email
 * pipeline, and returns a structured result. Button surfaces the
 * outcome inline; the operator refreshes the page to see the new
 * row state.
 */
export function ReplayInvoiceButton({ orderId }: { orderId: string }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  async function onClick() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(
        `/api/admin/invoices/replay/${encodeURIComponent(orderId)}`,
        { method: 'POST' }
      );
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        invoiceNumber?: string;
      };
      if (res.ok && body.ok) {
        setResult({
          ok: true,
          msg: `Sent · ${body.invoiceNumber ?? ''}`.trim(),
        });
        // Refresh after a short delay so the operator sees the new
        // row state without having to F5 manually.
        setTimeout(() => window.location.reload(), 1500);
      } else {
        setResult({
          ok: false,
          msg: body.error ?? `HTTP ${res.status}`,
        });
      }
    } catch (err) {
      setResult({
        ok: false,
        msg: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        style={{
          padding: '5px 11px',
          fontSize: 11,
          letterSpacing: 0.6,
          textTransform: 'uppercase',
          fontWeight: 600,
          border: '1px solid #334F65',
          background: busy ? '#eee' : '#fff',
          color: '#334F65',
          cursor: busy ? 'wait' : 'pointer',
          minHeight: 28,
        }}
      >
        {busy ? 'Replaying…' : 'Replay'}
      </button>
      {result && (
        <span
          style={{
            fontSize: 11,
            color: result.ok ? '#2a7' : '#c33',
            maxWidth: 160,
          }}
        >
          {result.msg}
        </span>
      )}
    </div>
  );
}
