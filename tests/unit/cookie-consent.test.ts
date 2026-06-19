import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * CookieConsent a11y baseline (audit F6).
 *
 * The component is a banner (not a modal) — it doesn't block the page,
 * so `role="region"` is correct; `aria-modal` would be a lie. What the
 * audit flagged was the missing keyboard contract + focus management.
 * This source-level pin makes a refactor that drops them visible.
 */

const SRC = readFileSync(
  join(process.cwd(), 'components', 'CookieConsent.tsx'),
  'utf8'
);

describe('CookieConsent — accessibility contract', () => {
  test('uses role="region" (banner, not modal)', () => {
    expect(SRC).toMatch(/role="region"/);
  });

  test('does NOT claim aria-modal as a JSX attribute (banner must not lie about modality)', () => {
    // Strict match: an `aria-modal="true"` or `aria-modal={...}`
    // attribute on a JSX element. JSDoc prose mentioning the term is
    // fine; only actual rendered attributes would lie.
    expect(SRC).not.toMatch(/aria-modal=/);
  });

  test('declares aria-label so screen readers announce the banner', () => {
    expect(SRC).toMatch(/aria-label="Cookie consent"/);
  });

  test('uses aria-live=polite so screen readers announce on appearance', () => {
    expect(SRC).toMatch(/aria-live="polite"/);
  });

  test('binds Escape to deny (keyboard escape hatch)', () => {
    expect(SRC).toMatch(/Escape/);
    // The handler should call deny() — match either explicit call or
    // the function reference inside the onKey body.
    expect(SRC).toMatch(/deny\(\)/);
  });

  test('moves focus to a button on open', () => {
    expect(SRC).toMatch(/primaryBtnRef/);
    expect(SRC).toMatch(/focus\(\)/);
  });

  test('snapshots + restores the previously-focused element on dismiss', () => {
    expect(SRC).toMatch(/lastFocusedRef/);
    expect(SRC).toMatch(/restoreFocus/);
  });
});
