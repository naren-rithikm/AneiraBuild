const STORAGE_KEY = 'aneira.analytics.consent';

export type ConsentChoice = 'granted' | 'denied' | 'unknown';

export function readConsent(): ConsentChoice {
  if (typeof window === 'undefined') return 'unknown';
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v === 'granted' || v === 'denied') return v;
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function writeConsent(choice: 'granted' | 'denied'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {}
}

export function hasAnalyticsConsent(): boolean {
  return readConsent() === 'granted';
}
