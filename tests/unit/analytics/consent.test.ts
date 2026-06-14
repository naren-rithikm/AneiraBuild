// Stage K — analytics consent.
//
// Vitest runs in node env; consent.ts checks `typeof window` so we shim a
// minimal window with a real localStorage-like store. Avoids pulling in jsdom
// (which isn't in the allow-listed deps for Stage K).
import { describe, test, expect, beforeEach } from 'vitest';

const KEY = 'aneira.analytics.consent';

beforeEach(() => {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  (globalThis as any).window = { localStorage };
});

async function importConsent() {
  // Re-import per test so module-level branches see the current globalThis.
  return await import('@/lib/analytics/consent');
}

describe('analytics consent', () => {
  test('readConsent returns unknown by default', async () => {
    const { readConsent } = await importConsent();
    expect(readConsent()).toBe('unknown');
  });

  test('writeConsent persists granted', async () => {
    const { readConsent, writeConsent, hasAnalyticsConsent } = await importConsent();
    writeConsent('granted');
    expect(readConsent()).toBe('granted');
    expect(hasAnalyticsConsent()).toBe(true);
  });

  test('writeConsent persists denied', async () => {
    const { readConsent, writeConsent, hasAnalyticsConsent } = await importConsent();
    writeConsent('denied');
    expect(readConsent()).toBe('denied');
    expect(hasAnalyticsConsent()).toBe(false);
  });

  test('invalid stored value treated as unknown', async () => {
    const { readConsent } = await importConsent();
    (globalThis as any).window.localStorage.setItem(KEY, 'junk');
    expect(readConsent()).toBe('unknown');
  });
});
