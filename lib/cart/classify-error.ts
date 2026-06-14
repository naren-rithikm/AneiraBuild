/**
 * Classify the result envelope from `addToCartAction` (or any cart mutation
 * action) into a discriminated outcome the storefront UI can react to.
 *
 * Stage H finish: when the reservation acquire loses the OOS race the
 * server action throws `ConflictError`, which `safe-action.ts`
 * `handleServerError` maps to `{ code: 'conflict', message: '...' }`.
 * `next-safe-action` puts that object into `result.serverError`.
 *
 * IMPORTANT: `result.serverError` is an OBJECT (`ActionErrorPayload`), NOT a
 * string. A naive `String(result.serverError).includes('conflict')` check
 * would always evaluate `'[object Object]'.includes(...)` → false and miss
 * the OOS case. We discriminate on `.code` instead.
 *
 * The defensive catch-block path is kept because some action lib versions
 * may throw instead of returning the envelope (rare, but cheap insurance).
 */
import type { ActionErrorPayload } from '@/lib/safe-action';

export type CartActionResult<TData> = {
  data?: TData | null;
  serverError?: ActionErrorPayload;
  validationErrors?: unknown;
};

export type CartSyncOutcome<TPayload> =
  | { ok: true; data: TPayload }
  | { ok: false; reason: 'out_of_stock' | 'error' };

/**
 * Classify a resolved action envelope.
 *
 * `TData` is the raw `result.data` shape (e.g. `{ cart: CartSnapshot }`).
 * `TPayload` is what the caller actually wants on the happy path
 * (e.g. `CartSnapshot`). The `extractData` mapper bridges them.
 */
export function classifyCartActionResult<TData, TPayload = TData>(
  result: CartActionResult<TData> | null | undefined,
  extractData: (data: TData) => TPayload | null = (d) => d as unknown as TPayload
): CartSyncOutcome<TPayload> {
  if (result?.serverError) {
    if (result.serverError.code === 'conflict') {
      return { ok: false, reason: 'out_of_stock' };
    }
    return { ok: false, reason: 'error' };
  }
  if (result?.data) {
    const payload = extractData(result.data);
    if (payload) return { ok: true, data: payload };
  }
  return { ok: false, reason: 'error' };
}

/** Classify a thrown error (defensive path; envelope-returning libs rarely
 *  throw, but we want a single source of truth for the OOS string). */
export function classifyCartActionError(err: unknown): 'out_of_stock' | 'error' {
  // If it carries the ActionError shape from lib/safe-action, prefer the
  // typed code; fall back to message inspection for arbitrary throws.
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'conflict'
  ) {
    return 'out_of_stock';
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (
    msg.includes('just claimed') ||
    msg.includes('out of stock') ||
    msg.includes('conflict')
  ) {
    return 'out_of_stock';
  }
  return 'error';
}
