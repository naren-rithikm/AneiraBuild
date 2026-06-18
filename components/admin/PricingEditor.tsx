'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  executeRecomputeAction,
  previewRecomputeAction,
  saveMetalRatesAction,
  type AdminRatesView,
  type SaveRatesInput,
} from '@/actions/pricing';
import type { RecomputePlan, RecomputeRunResult } from '@/lib/pricing/recompute';

type Field = keyof SaveRatesInput;

const LABELS: Record<Field, { title: string; unit: string }> = {
  gold_22k: { title: 'Gold 22k', unit: '₹ / g' },
  gold_18k: { title: 'Gold 18k', unit: '₹ / g' },
  gold_14k: { title: 'Gold 14k', unit: '₹ / g' },
  silver_925: { title: 'Silver 925', unit: '₹ / g' },
  rose_gold: { title: 'Rose Gold', unit: '₹ / g' },
  platinum: { title: 'Platinum', unit: '₹ / g' },
  lab_diamond_per_carat: { title: 'Lab-grown Diamond', unit: '₹ / ct' },
};

const ORDER: Field[] = [
  'gold_22k',
  'gold_18k',
  'gold_14k',
  'silver_925',
  'rose_gold',
  'platinum',
  'lab_diamond_per_carat',
];

export default function PricingEditor({ initial }: { initial: AdminRatesView }) {
  const router = useRouter();
  const [rates, setRates] = useState<SaveRatesInput>(initial.rates);
  const [showRateBar, setShowRateBar] = useState<boolean>(initial.showRateBar);
  const [saving, startSave] = useTransition();
  const [previewing, startPreview] = useTransition();
  const [executing, startExecute] = useTransition();
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<RecomputePlan | null>(null);
  const [result, setResult] = useState<RecomputeRunResult | null>(null);

  const handleField =
    (k: Field) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = Number(e.target.value);
      setRates((p) => ({ ...p, [k]: Number.isFinite(next) && next >= 0 ? next : 0 }));
      setSavedAt(null);
      setPlan(null);
      setResult(null);
    };

  const onSave = () => {
    setError(null);
    startSave(async () => {
      const r = await saveMetalRatesAction({ ...rates, show: showRateBar });
      if (r.ok) {
        setSavedAt(Date.now());
        router.refresh();
      } else {
        setError(r.error);
      }
    });
  };

  const onPreview = () => {
    setError(null);
    setResult(null);
    startPreview(async () => {
      const r = await previewRecomputeAction();
      if (r.ok) setPlan(r.plan);
      else setError(r.error);
    });
  };

  const onExecute = () => {
    if (!plan) return;
    const confirmed = window.confirm(
      `Update ${plan.totals.toUpdate} product prices on Shopify? This will charge customers the new amounts immediately.`
    );
    if (!confirmed) return;
    setError(null);
    startExecute(async () => {
      const r = await executeRecomputeAction();
      if (r.ok) {
        setResult(r.result);
        setPlan(null);
        router.refresh();
      } else {
        setError(r.error);
      }
    });
  };

  const busy = saving || previewing || executing;

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Metal Prices &amp; Recompute</h1>
          <p>
            Set today&rsquo;s rates and push them to every product price in
            Shopify. Owner only.
          </p>
        </div>
      </div>

      <div className="adm-panel">
        <h2 style={{ marginTop: 0 }}>Today&rsquo;s rates</h2>
        <div className="adm-row" style={{ flexWrap: 'wrap', gap: 16 }}>
          {ORDER.map((k) => (
            <div
              key={k}
              className="adm-field"
              style={{ flex: '1 1 220px', minWidth: 220 }}
            >
              <label htmlFor={`rate-${k}`}>
                {LABELS[k].title}{' '}
                <span style={{ opacity: 0.6 }}>({LABELS[k].unit})</span>
              </label>
              <input
                id={`rate-${k}`}
                type="number"
                min={0}
                step="0.01"
                value={rates[k]}
                onChange={handleField(k)}
                disabled={busy}
              />
              <RateMeta rows={initial.rows} field={k} />
            </div>
          ))}
        </div>

        <div
          className="adm-field adm-checkbox"
          style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <input
            id="show-rate-bar"
            type="checkbox"
            checked={showRateBar}
            onChange={(e) => {
              setShowRateBar(e.target.checked);
              setSavedAt(null);
            }}
            disabled={busy}
          />
          <label htmlFor="show-rate-bar">
            Show today&rsquo;s rates in the bar at the top of every customer
            page
          </label>
        </div>

        <div className="adm-bar" style={{ marginTop: 16, gap: 12 }}>
          <button
            type="button"
            className="adm-btn"
            onClick={onSave}
            disabled={busy}
          >
            {saving ? 'Saving…' : 'Save rates'}
          </button>
          {savedAt && (
            <span className="adm-msg ok">Saved {new Date(savedAt).toLocaleTimeString()}.</span>
          )}
        </div>
      </div>

      <div className="adm-panel">
        <h2 style={{ marginTop: 0 }}>Recompute product prices</h2>
        <p>
          <strong>1.</strong> Click <em>Dry-run preview</em> to see how many
          products will change, and by how much, without touching Shopify.
          <br />
          <strong>2.</strong> Review the table. If anything looks wrong (e.g.{' '}
          <em>missing metafields</em>), fix the products in Shopify first.
          <br />
          <strong>3.</strong> Click <em>Apply recompute</em> to push the new
          prices live.
        </p>

        <div className="adm-bar" style={{ gap: 12 }}>
          <button
            type="button"
            className="adm-btn"
            onClick={onPreview}
            disabled={busy}
          >
            {previewing ? 'Previewing…' : 'Dry-run preview'}
          </button>
          <button
            type="button"
            className="adm-btn"
            onClick={onExecute}
            disabled={busy || !plan || plan.totals.toUpdate === 0}
            style={{ background: plan && plan.totals.toUpdate > 0 ? undefined : '#999' }}
          >
            {executing ? 'Applying…' : `Apply recompute${plan ? ` (${plan.totals.toUpdate})` : ''}`}
          </button>
        </div>

        {error && (
          <div className="adm-msg err" role="alert" style={{ marginTop: 12 }}>
            {error}
          </div>
        )}

        {plan && <PlanReport plan={plan} />}
        {result && <ResultReport result={result} />}
      </div>
    </>
  );
}

function RateMeta({ rows, field }: { rows: AdminRatesView['rows']; field: Field }) {
  const row = rows.find((r) => r.metalType === field);
  if (!row) return null;
  const when = new Date(row.updatedAt);
  const ago = when.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <small style={{ opacity: 0.7, marginTop: 4, display: 'block' }}>
      Last updated {ago}
      {row.updatedBy ? ` by ${row.updatedBy}` : ''}
    </small>
  );
}

function PlanReport({ plan }: { plan: RecomputePlan }) {
  const changes = plan.rows.filter((r) => r.decision === 'update');
  const skipMissing = plan.rows.filter((r) => r.decision === 'skip_missing');
  const skipRate = plan.rows.filter((r) => r.decision === 'skip_rate');
  const sorted = [...changes].sort(
    (a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0)
  );
  return (
    <div style={{ marginTop: 16 }}>
      <h3>Preview</h3>
      <ul style={{ lineHeight: 1.8 }}>
        <li>
          <strong>{plan.totals.total}</strong> total variants
        </li>
        <li>
          <strong>{plan.totals.toUpdate}</strong> will be updated
        </li>
        <li>
          <strong>{plan.totals.skippedUnchanged}</strong> skipped — price
          unchanged
        </li>
        <li>
          <strong>{plan.totals.skippedMissing}</strong> skipped — missing or
          invalid metafields (metal_type / metal_weight_grams / etc.)
        </li>
        <li>
          <strong>{plan.totals.skippedRate}</strong> skipped — rate not set
        </li>
      </ul>

      {sorted.length > 0 && (
        <details style={{ marginTop: 12 }} open>
          <summary>
            Changes ({sorted.length}) — largest delta first
          </summary>
          <table className="adm-table" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>Product</th>
                <th>Variant</th>
                <th style={{ textAlign: 'right' }}>Current</th>
                <th style={{ textAlign: 'right' }}>New</th>
                <th style={{ textAlign: 'right' }}>Δ</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.variantId}>
                  <td>{r.productTitle}</td>
                  <td>{r.variantTitle}</td>
                  <td style={{ textAlign: 'right' }}>
                    ₹{r.currentPriceInr.toLocaleString('en-IN')}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    ₹{r.newPriceInr?.toLocaleString('en-IN')}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      color: (r.delta ?? 0) > 0 ? '#1a7f37' : '#b91c1c',
                    }}
                  >
                    {(r.delta ?? 0) > 0 ? '+' : ''}
                    ₹{(r.delta ?? 0).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {skipMissing.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary>
            Missing metafields ({skipMissing.length}) — fix in Shopify
          </summary>
          <ul>
            {skipMissing.map((r) => (
              <li key={r.variantId}>
                <strong>{r.productTitle}</strong> — {r.variantTitle} (
                {r.skipReason})
              </li>
            ))}
          </ul>
        </details>
      )}

      {skipRate.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary>Rate not set ({skipRate.length})</summary>
          <ul>
            {skipRate.map((r) => (
              <li key={r.variantId}>
                <strong>{r.productTitle}</strong> — {r.variantTitle}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ResultReport({ result }: { result: RecomputeRunResult }) {
  return (
    <div style={{ marginTop: 16 }}>
      <h3>Recompute result</h3>
      <ul style={{ lineHeight: 1.8 }}>
        <li>
          Status: <strong>{result.status}</strong>
        </li>
        <li>
          Updated: <strong>{result.productsUpdated}</strong>
        </li>
        <li>
          Skipped: <strong>{result.productsSkipped}</strong>
        </li>
        <li>
          Failed: <strong>{result.productsFailed}</strong>
        </li>
        {result.runId && (
          <li>
            Run ID: <code>{result.runId}</code>
          </li>
        )}
      </ul>
      {result.errors.length > 0 && (
        <details>
          <summary>Errors ({result.errors.length})</summary>
          <ul>
            {result.errors.slice(0, 50).map((e, i) => (
              <li key={i}>
                <code>{e.variantId}</code>: {e.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
