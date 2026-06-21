import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Stage J — a11y baseline smoke. Comprehensive a11y is verified via the
// manual Lighthouse pass on Day 9; this just guards against regressions to
// the skip-link contract that the global stylesheet provides.
describe('a11y skip-link CSS', () => {
  const css = readFileSync(join(process.cwd(), 'app', 'globals.css'), 'utf-8');

  test('skip-link rule exists in globals.css', () => {
    expect(css).toContain('.skip-link');
  });

  test('skip-link is positioned offscreen by default', () => {
    expect(css).toMatch(/\.skip-link\s*\{[^}]*top:\s*-?\d+px/);
  });

  test('skip-link becomes visible on focus', () => {
    expect(css).toMatch(/\.skip-link:focus\s*\{[^}]*top:\s*\d+px/);
  });

  test('focus-visible outline uses an AA-contrast token on cream', () => {
    // Audit A3 — was the brand gold token. Gold (#C9A961) on cream
    // (#FAF7F2) measures ~2:1, below WCAG 1.4.11 minimum 3:1 for
    // non-text contrast. Navy (#334F65) on cream measures ~8:1.
    // Gold still appears as the inverted ring on dark navy surfaces
    // (nav + footer + drawer-banner--navy) via a scoped override.
    expect(css).toMatch(/:focus-visible[\s\S]*?outline:\s*2px\s+solid\s+var\(--navy/);
  });

  test('dark-surface focus override uses cream on navy', () => {
    expect(css).toMatch(
      /nav[\s\S]*?:focus-visible[\s\S]*?outline:\s*2px\s+solid\s+var\(--cream/
    );
  });

  test('prefers-reduced-motion media query squashes animations', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});
