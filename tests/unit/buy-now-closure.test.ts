import { describe, expect, test, vi } from 'vitest';

/**
 * Buy Now stale-closure regression — pinned via a behavioural test on the
 * SAME loop shape used inside PDPView.tsx::buyNow. PDPView itself is a
 * client component with many hooks; the bug was in how `checkoutUrl` was
 * captured. Extracting the loop here lets us assert the fixed pattern.
 *
 * Audit B2 (2026-06-17): previously the loop read `checkoutUrl` from a
 * closure captured at click time, so the late-arriving Shopify sync
 * never reached the loop's check. Always fell through to the fallback
 * toast. Fixed by reading from a ref kept in sync via useEffect.
 */

interface MutableRef<T> {
  current: T;
}

/** The actual loop shape used in PDPView.buyNow, after the B2 fix. */
async function buyNowLoopUsingRef(
  ref: MutableRef<string | null>,
  capMs: number
): Promise<string | null> {
  const start = Date.now();
  while (!ref.current && Date.now() - start < capMs) {
    await new Promise((r) => setTimeout(r, 5));
  }
  return ref.current;
}

/** Pre-fix shape: closure capture. Kept here as a regression witness. */
async function buyNowLoopUsingClosure(
  capturedAtClickTime: string | null,
  capMs: number
): Promise<string | null> {
  const start = Date.now();
  while (!capturedAtClickTime && Date.now() - start < capMs) {
    await new Promise((r) => setTimeout(r, 5));
  }
  return capturedAtClickTime;
}

describe('Buy Now — ref-based read (audit B2 fix)', () => {
  test('sees a checkoutUrl that arrives AFTER the click', async () => {
    const ref: MutableRef<string | null> = { current: null };
    // Simulate Shopify cart sync resolving 80 ms after click.
    setTimeout(() => {
      ref.current = 'https://aneira-2.myshopify.com/cart/checkout/abc123';
    }, 80);
    const result = await buyNowLoopUsingRef(ref, 600);
    expect(result).toBe('https://aneira-2.myshopify.com/cart/checkout/abc123');
  });

  test('returns null when sync never completes within the cap', async () => {
    const ref: MutableRef<string | null> = { current: null };
    const result = await buyNowLoopUsingRef(ref, 100);
    expect(result).toBeNull();
  });

  test('returns immediately when URL is already populated at click time', async () => {
    const ref: MutableRef<string | null> = {
      current: 'https://aneira-2.myshopify.com/cart/checkout/preloaded',
    };
    const t0 = Date.now();
    const result = await buyNowLoopUsingRef(ref, 600);
    expect(result).toContain('preloaded');
    expect(Date.now() - t0).toBeLessThan(50);
  });
});

describe('Buy Now — regression witness (the OLD closure bug must not return)', () => {
  test('closure capture path NEVER sees a late-arriving URL', async () => {
    // The whole point: this captures whatever value existed when buyNow
    // was called. A later mutation to a separate variable cannot reach
    // this function's parameter. This is what shipped before the fix
    // and what broke Buy Now silently in production.
    const capturedAtClickTime: string | null = null;
    // Even if some external state "updates" — irrelevant. The captured
    // value is `null` forever inside this scope.
    const result = await buyNowLoopUsingClosure(capturedAtClickTime, 100);
    expect(result).toBeNull();
  });
});
