'use client';

import { useState } from 'react';

type Result = {
  serviceable: boolean;
  pincode: string;
  etaDays: number | null;
  codAvailable: boolean;
  freeShippingEligible: boolean;
  source: 'shiprocket' | 'stub' | 'cache';
};

export default function PincodeCheck({ orderValueInr }: { orderValueInr?: number }) {
  const [pincode, setPincode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      setError('Enter a valid 6-digit pincode.');
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const params = new URLSearchParams({ pincode });
      if (orderValueInr) params.set('orderValueInr', String(orderValueInr));
      const r = await fetch(`/api/pincode?${params.toString()}`);
      if (r.status === 429) {
        setError('Too many checks. Try again in an hour.');
        return;
      }
      if (!r.ok) {
        setError('Could not check this pincode right now.');
        return;
      }
      const data: Result = await r.json();
      setResult(data);
    } catch {
      setError('Network error. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pincode-check">
      <form onSubmit={onCheck} className="pincode-form">
        <label className="pincode-label">
          <span>Delivery pincode</span>
          <div className="pincode-row">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              pattern="[1-9][0-9]{5}"
              value={pincode}
              onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
              placeholder="600088"
              required
            />
            <button type="submit" disabled={busy} className="btn btn--secondary">
              {busy ? 'Checking…' : 'Check'}
            </button>
          </div>
        </label>
      </form>
      {error && <p className="pincode-error">{error}</p>}
      {result && (
        <div className={`pincode-result ${result.serviceable ? 'ok' : 'no'}`}>
          {result.serviceable ? (
            <>
              <strong>
                Delivered in {result.etaDays ?? 3}–{(result.etaDays ?? 3) + 1} days.
              </strong>
              {result.codAvailable ? (
                <div className="pincode-cod ok">Cash on Delivery available.</div>
              ) : (
                <div className="pincode-cod no">Prepaid only on this pincode.</div>
              )}
              {result.freeShippingEligible ? (
                <div className="pincode-cod ok">Free insured shipping.</div>
              ) : (
                <div className="pincode-cod muted">
                  Add ₹{(50_000 - (orderValueInr ?? 0)).toLocaleString('en-IN')} more for free
                  insured shipping.
                </div>
              )}
              {result.source === 'stub' && (
                <div className="pincode-meta">(showing estimate — real ETA at checkout)</div>
              )}
            </>
          ) : (
            <strong>Sorry — we don&apos;t ship to this pincode yet.</strong>
          )}
        </div>
      )}
    </div>
  );
}
