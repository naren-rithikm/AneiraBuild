/**
 * Stage H finish: OOS race detection on the storefront.
 *
 * The race-toast UX hinges on a single discriminator: does
 * `result.serverError.code === 'conflict'` map to `out_of_stock`?
 *
 * `next-safe-action` puts the `ActionErrorPayload` OBJECT (not a string)
 * into `serverError`. A naive `String(result.serverError).includes(...)`
 * check evaluates `'[object Object]'.includes(...)` → false and the OOS
 * race silently fails. These tests pin that down.
 */
import { describe, expect, test } from 'vitest';
import {
  classifyCartActionError,
  classifyCartActionResult,
  type CartActionResult,
} from '@/lib/cart/classify-error';

type FakeCart = { id: string };
type FakeData = { cart: FakeCart };

describe('classifyCartActionResult', () => {
  test('happy path: data.cart present → ok:true', () => {
    const result: CartActionResult<FakeData> = {
      data: { cart: { id: 'gid://shopify/Cart/abc' } },
    };
    const outcome = classifyCartActionResult(result, (d) => d?.cart ?? null);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.data.id).toBe('gid://shopify/Cart/abc');
  });

  test('OOS race: serverError.code === "conflict" → out_of_stock', () => {
    const result: CartActionResult<FakeData> = {
      serverError: {
        code: 'conflict',
        message: 'This piece was just claimed by another buyer.',
      },
    };
    const outcome = classifyCartActionResult(result, (d) => d?.cart ?? null);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe('out_of_stock');
  });

  test('generic server error: serverError.code === "internal" → error', () => {
    const result: CartActionResult<FakeData> = {
      serverError: {
        code: 'internal',
        message: 'Something went wrong. Please try again.',
      },
    };
    const outcome = classifyCartActionResult(result, (d) => d?.cart ?? null);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe('error');
  });

  test('rate-limited error: serverError.code === "rate_limited" → error (not OOS)', () => {
    const result: CartActionResult<FakeData> = {
      serverError: {
        code: 'rate_limited',
        message: 'Too many requests, please slow down.',
        retryAfterMs: 1000,
      },
    };
    const outcome = classifyCartActionResult(result, (d) => d?.cart ?? null);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe('error');
  });

  test('null/undefined result → error', () => {
    expect(classifyCartActionResult(null).ok).toBe(false);
    expect(classifyCartActionResult(undefined).ok).toBe(false);
  });

  test('empty data envelope → error (not happy-path)', () => {
    const result: CartActionResult<FakeData> = { data: null };
    const outcome = classifyCartActionResult(result, (d) => d?.cart ?? null);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe('error');
  });

  test('regression: serverError as object is NOT misread as a string', () => {
    // This is the bug the spec template would have shipped: stringifying
    // the object yields '[object Object]', which never contains 'conflict'.
    // Sanity check that JS still works this way so future regressions show.
    const payload = { code: 'conflict', message: 'oh no' };
    expect(String(payload)).toBe('[object Object]');
    expect(String(payload).includes('conflict')).toBe(false);

    // Meanwhile, our discriminator picks up `code` directly.
    const result: CartActionResult<FakeData> = { serverError: payload as never };
    const outcome = classifyCartActionResult(result, (d) => d?.cart ?? null);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe('out_of_stock');
  });
});

describe('classifyCartActionError (defensive throw path)', () => {
  test('ActionError-shaped throw with code=conflict → out_of_stock', () => {
    const err = Object.assign(new Error('claim'), { code: 'conflict' });
    expect(classifyCartActionError(err)).toBe('out_of_stock');
  });

  test('Error message containing "just claimed" → out_of_stock', () => {
    expect(
      classifyCartActionError(new Error('This piece was just claimed by another buyer.'))
    ).toBe('out_of_stock');
  });

  test('Error message containing "out of stock" → out_of_stock', () => {
    expect(classifyCartActionError(new Error('Item out of stock'))).toBe(
      'out_of_stock'
    );
  });

  test('generic Error → error', () => {
    expect(classifyCartActionError(new Error('network failure'))).toBe('error');
  });

  test('non-Error throw (string) → error', () => {
    expect(classifyCartActionError('boom')).toBe('error');
  });

  test('null → error', () => {
    expect(classifyCartActionError(null)).toBe('error');
  });
});
