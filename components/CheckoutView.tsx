'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  cartSubtotal,
  inr,
  lineKey,
  useStore,
  type CartLine,
} from './StoreProvider';
import { getProduct } from '@/lib/products';
import { getBuyNow, type BuyNowItem } from '@/lib/buy-now';

// Cashfree JS SDK (v3) is loaded from their CDN on demand. Minimal typing.
type CashfreeInstance = {
  checkout: (opts: {
    paymentSessionId: string;
    redirectTarget?: '_self' | '_blank' | '_modal';
  }) => void;
};
type CashfreeFactory = (opts: { mode: 'sandbox' | 'production' }) => CashfreeInstance;

let sdkPromise: Promise<CashfreeFactory> | null = null;
function loadCashfreeSdk(): Promise<CashfreeFactory> {
  const w = window as unknown as { Cashfree?: CashfreeFactory };
  if (w.Cashfree) return Promise.resolve(w.Cashfree);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<CashfreeFactory>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    s.async = true;
    s.onload = () => {
      const f = (window as unknown as { Cashfree?: CashfreeFactory }).Cashfree;
      if (f) resolve(f);
      else reject(new Error('Payment SDK unavailable'));
    };
    s.onerror = () => reject(new Error('Failed to load payment SDK'));
    document.head.appendChild(s);
  });
  return sdkPromise;
}

type LineRow = { key: string; name: string; image: string; qty: number; lineTotal: number };

function resolveLine(line: CartLine): LineRow {
  const seed = getProduct(line.id);
  const name = line.productTitle ?? seed?.name ?? line.id;
  const image = line.image ?? seed?.images[0] ?? '';
  const unit = line.unitPrice ?? seed?.price ?? 0;
  const lineTotal = line.lineTotal ?? unit * line.qty;
  return { key: lineKey(line), name, image, qty: line.qty, lineTotal };
}

export default function CheckoutView({
  paymentConfigured,
  buyNow = false,
}: {
  paymentConfigured: boolean;
  /** Single-item "Buy It Now" checkout (item read from localStorage) vs the
   *  full cart. */
  buyNow?: boolean;
}) {
  const { cart, showToast } = useStore();
  // Buy-now item is read from localStorage on mount. `loaded` gates the empty
  // state so we don't flash "nothing to check out" before reading storage.
  const [buyNowItem, setBuyNowItem] = useState<BuyNowItem | null>(null);
  const [loaded, setLoaded] = useState(!buyNow);
  useEffect(() => {
    if (buyNow) {
      setBuyNowItem(getBuyNow());
      setLoaded(true);
    }
  }, [buyNow]);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const rows = useMemo<LineRow[]>(() => {
    if (buyNow) {
      return buyNowItem
        ? [
            {
              key: buyNowItem.id,
              name: buyNowItem.name,
              image: buyNowItem.image,
              qty: buyNowItem.qty,
              lineTotal: buyNowItem.price * buyNowItem.qty,
            },
          ]
        : [];
    }
    return cart.map(resolveLine);
  }, [buyNow, buyNowItem, cart]);
  const subtotal = useMemo(
    () =>
      buyNow
        ? buyNowItem
          ? buyNowItem.price * buyNowItem.qty
          : 0
        : cartSubtotal(cart),
    [buyNow, buyNowItem, cart]
  );
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = (): string | null => {
    if (!form.name.trim()) return 'Please enter your name.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) return 'Enter a valid email.';
    if (!/^[0-9]{10}$/.test(form.phone)) return 'Enter a 10-digit mobile number.';
    if (!form.address.trim() || !form.city.trim() || !form.state.trim())
      return 'Please complete your shipping address.';
    if (!/^[1-9][0-9]{5}$/.test(form.pincode)) return 'Enter a valid 6-digit pincode.';
    return null;
  };

  const onPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const v = validate();
    if (v) {
      setError(v);
      return;
    }
    if (rows.length === 0) {
      setError('There is nothing to check out.');
      return;
    }
    setBusy(true);
    try {
      const note = `${rows.reduce((n, r) => n + r.qty, 0)} item(s); ship ${form.pincode}`;
      const res = await fetch('/api/checkout/cashfree', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Audit fix — drop client-supplied `amount` + `email` from the
        // body. Server now reads the total from the Shopify cart cookie
        // and the email from the signed-in Customer Account API session,
        // so a tampered devtools payload can't change either value.
        body: JSON.stringify({
          customer: { name: form.name.trim(), phone: form.phone.trim() },
          note,
        }),
      });
      const data = await res.json();
      if (data.configured === false) {
        setNotice(
          'Online payment isn’t switched on yet. Add your Cashfree API keys to go live — your order details are ready.'
        );
        return;
      }
      if (!res.ok) {
        setError(data.error ?? 'Could not start payment.');
        return;
      }
      // Persist shipping locally so the success page can show/confirm it.
      try {
        window.localStorage.setItem(
          'aneira.checkout.pending',
          JSON.stringify({
            orderId: data.orderId,
            form,
            subtotal,
            mode: buyNow ? 'buynow' : 'cart',
          })
        );
      } catch {}
      const Cashfree = await loadCashfreeSdk();
      const cf = Cashfree({ mode: data.mode });
      cf.checkout({ paymentSessionId: data.paymentSessionId, redirectTarget: '_self' });
    } catch {
      setError('Something went wrong starting payment. Please try again.');
      showToast('Payment could not start', 'error');
    } finally {
      setBusy(false);
    }
  };

  // While reading the buy-now item from storage, render nothing (avoids a
  // flash of the empty state on a fresh /checkout?mode=buynow load).
  if (!loaded) return null;

  if (rows.length === 0) {
    return (
      <div className="container checkout-wrap">
        <header className="reveal">
          <span className="label">Checkout</span>
          <h1 className="h-display">
            {buyNow ? (
              <>Nothing to <em>buy</em> here.</>
            ) : (
              <>Your cart is <em>empty</em>.</>
            )}
          </h1>
        </header>
        <p className="account-empty">
          {buyNow ? 'This buy-now session has expired. ' : 'Add a piece first. '}
          <Link href="/shop">Browse the collection →</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="container checkout-wrap">
      <header className="reveal">
        <span className="label">Checkout</span>
        <h1 className="h-display">Review &amp; <em>pay</em>.</h1>
      </header>

      <div className="checkout-grid">
        {/* ── Order summary ── */}
        <section className="checkout-summary" aria-label="Order summary">
          <h2 className="checkout-section-title">Your order</h2>
          <ul className="checkout-lines">
            {rows.map((r) => (
              <li key={r.key} className="checkout-line">
                {r.image && (
                  <Image
                    className="checkout-line-img"
                    src={r.image}
                    alt=""
                    aria-hidden="true"
                    width={64}
                    height={80}
                    sizes="64px"
                  />
                )}
                <div className="checkout-line-info">
                  <span className="checkout-line-name">{r.name}</span>
                  <span className="checkout-line-qty">Qty {r.qty}</span>
                </div>
                <span className="checkout-line-price">{inr(r.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <div className="checkout-totals">
            <div className="checkout-total-row">
              <span>Subtotal</span>
              <span>{inr(subtotal)}</span>
            </div>
            <div className="checkout-total-row">
              <span>Shipping</span>
              <span>Calculated after address</span>
            </div>
            <div className="checkout-total-row total">
              <span>Total</span>
              <span className="amount">{inr(subtotal)}</span>
            </div>
          </div>
          <p className="checkout-note">GST inclusive · Insured shipping · BIS hallmarked</p>
        </section>

        {/* ── Details + pay ── */}
        <section className="checkout-form-col" aria-label="Your details">
          <h2 className="checkout-section-title">Your details</h2>
          {!paymentConfigured && (
            <p className="checkout-banner">
              Test mode — online payment isn’t configured yet. You can fill the
              form; the Pay button activates once Cashfree keys are added.
            </p>
          )}
          <form className="checkout-form" onSubmit={onPay} noValidate>
            <label className="checkout-field">
              <span>Full name</span>
              <input value={form.name} onChange={set('name')} autoComplete="name" required />
            </label>
            <div className="checkout-field-row">
              <label className="checkout-field">
                <span>Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={set('email')}
                  autoComplete="email"
                  required
                />
              </label>
              <label className="checkout-field">
                <span>Mobile (10-digit)</span>
                <input
                  inputMode="numeric"
                  maxLength={10}
                  value={form.phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, '') }))
                  }
                  autoComplete="tel-national"
                  required
                />
              </label>
            </div>
            <label className="checkout-field">
              <span>Shipping address</span>
              <input value={form.address} onChange={set('address')} autoComplete="street-address" required />
            </label>
            <div className="checkout-field-row">
              <label className="checkout-field">
                <span>City</span>
                <input value={form.city} onChange={set('city')} autoComplete="address-level2" required />
              </label>
              <label className="checkout-field">
                <span>State</span>
                <input value={form.state} onChange={set('state')} autoComplete="address-level1" required />
              </label>
              <label className="checkout-field">
                <span>Pincode</span>
                <input
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pincode}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, pincode: e.target.value.replace(/\D/g, '') }))
                  }
                  autoComplete="postal-code"
                  required
                />
              </label>
            </div>

            {error && <p className="checkout-error">{error}</p>}
            {notice && <p className="checkout-banner">{notice}</p>}

            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
              {busy ? 'Starting payment…' : `Pay ${inr(subtotal)} securely`}
              {!busy && <span className="arrow"> →</span>}
            </button>
            <p className="checkout-secure">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M4 7V5a4 4 0 0 1 8 0v2M3 7h10v7H3z" stroke="currentColor" strokeWidth="1.2" />
              </svg>
              Payments secured by Cashfree · UPI, cards, netbanking &amp; wallets
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}
