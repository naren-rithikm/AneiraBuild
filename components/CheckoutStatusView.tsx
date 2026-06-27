'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useStore } from './StoreProvider';
import { clearBuyNow } from '@/lib/buy-now';

/* Audit fix — added a 'pending' state. Cashfree returns order_status
   = 'ACTIVE' while the customer is still on the hosted payment page
   (or has just returned to /checkout/status before Cashfree finishes
   marking the order PAID). Previously we collapsed ACTIVE into
   'failed' + told the customer "you have not been charged" — which is
   wrong and led to double-payments when they hit Try again. */
type Phase = 'checking' | 'paid' | 'pending' | 'failed' | 'unknown';

export default function CheckoutStatusView() {
  const { clearCart } = useStore();
  const [phase, setPhase] = useState<Phase>('checking');
  const [orderId, setOrderId] = useState<string | null>(null);
  const cleared = useRef(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('order_id');
    setOrderId(id);
    if (!id) {
      setPhase('unknown');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/checkout/cashfree?order_id=${encodeURIComponent(id)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (cancelled) return;
        if (data.paid) {
          setPhase('paid');
          if (!cleared.current) {
            cleared.current = true;
            // Clear only what was checked out: the buy-now buffer for a
            // buy-now payment, otherwise the cart.
            let mode = 'cart';
            try {
              const pending = JSON.parse(
                window.localStorage.getItem('aneira.checkout.pending') || '{}'
              );
              mode = pending.mode === 'buynow' ? 'buynow' : 'cart';
            } catch {
              /* default to cart */
            }
            if (mode === 'buynow') clearBuyNow();
            else clearCart();
            try {
              window.localStorage.removeItem('aneira.checkout.pending');
            } catch {}
          }
        } else if (data.configured === false) {
          setPhase('unknown');
        } else if (data.status === 'ACTIVE') {
          // Cashfree hasn't confirmed yet — payment may still complete.
          // Show a pending state with a poll hint instead of the failed
          // copy. The customer should NOT see "not charged" here.
          setPhase('pending');
        } else {
          // EXPIRED | CANCELLED | TERMINATED | TERMINATION_REQUESTED.
          setPhase('failed');
        }
      } catch {
        if (!cancelled) setPhase('unknown');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearCart]);

  return (
    <div className="container checkout-wrap checkout-status">
      {phase === 'checking' && (
        <>
          <span className="label">Payment</span>
          <h1 className="h-display">Confirming your payment…</h1>
          <p className="account-meta">This only takes a moment.</p>
        </>
      )}

      {phase === 'paid' && (
        <>
          <span className="label">Thank you</span>
          <h1 className="h-display">Payment <em>received</em>.</h1>
          <p className="account-meta">
            {orderId ? <>Order reference <strong>{orderId}</strong>. </> : null}
            We’ve emailed your confirmation. Our atelier will be in touch about
            dispatch.
          </p>
          <div className="checkout-status-actions">
            <Link className="btn btn--primary" href="/shop">
              Continue shopping <span className="arrow">→</span>
            </Link>
            <Link className="btn btn--secondary" href="/account/orders">
              View orders
            </Link>
          </div>
        </>
      )}

      {/* Audit fix — distinct copy for ACTIVE (still pending) vs
          truly failed. Pending must NOT tell the customer they
          haven't been charged — a real-time bank confirmation may
          still flip the order to PAID; we ask them to wait + refresh
          before retrying so we don't trigger a double-payment. */}
      {phase === 'pending' && (
        <>
          <span className="label">Payment</span>
          <h1 className="h-display">Confirming your payment…</h1>
          <p className="account-meta">
            Your bank is still confirming this transaction. We'll email you the
            moment it settles — usually within a minute.
            {orderId ? (
              <>
                {' '}Reference <strong>{orderId}</strong>.
              </>
            ) : null}
            Please do not retry the payment.
          </p>
          <div className="checkout-status-actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => window.location.reload()}
            >
              Refresh status <span className="arrow">→</span>
            </button>
            <Link className="btn btn--secondary" href="/account/orders">
              View orders
            </Link>
          </div>
        </>
      )}

      {phase === 'failed' && (
        <>
          <span className="label">Payment</span>
          <h1 className="h-display">Payment <em>not completed</em>.</h1>
          <p className="account-meta">
            Your payment didn’t go through and you have not been charged. Your
            cart is still saved.
          </p>
          <div className="checkout-status-actions">
            <Link className="btn btn--primary" href="/checkout">
              Try again <span className="arrow">→</span>
            </Link>
            <Link className="btn btn--secondary" href="/shop">
              Back to shop
            </Link>
          </div>
        </>
      )}

      {phase === 'unknown' && (
        <>
          <span className="label">Payment</span>
          <h1 className="h-display">We couldn’t confirm this payment.</h1>
          <p className="account-meta">
            If you were charged, it will reflect shortly and we’ll email you. For
            help, contact us with any reference you have.
          </p>
          <div className="checkout-status-actions">
            <Link className="btn btn--primary" href="/shop">
              Back to shop
            </Link>
            <Link className="btn btn--secondary" href="/contact">
              Contact us
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
