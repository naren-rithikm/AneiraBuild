import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Stage J perf budget smoke tests.
 *
 * These don't measure runtime perf — that needs Lighthouse on a real URL.
 * They lock down the static decisions that drive the wins so a future
 * refactor can't silently regress them.
 */
describe('Stage J perf budgets', () => {
  test('next.config declares AVIF + WebP image formats', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'next.config.mjs'),
      'utf8'
    );
    expect(src).toMatch(/formats:\s*\[\s*['"]image\/avif['"]/);
    expect(src).toMatch(/['"]image\/webp['"]/);
  });

  test('next.config pins a minimumCacheTTL for optimized images', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'next.config.mjs'),
      'utf8'
    );
    expect(src).toMatch(/minimumCacheTTL:\s*\d+/);
  });

  test('layout preconnects to Shopify CDN', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'app/layout.tsx'),
      'utf8'
    );
    expect(src).toMatch(/rel=["']preconnect["'][^>]*cdn\.shopify\.com/);
  });

  test('layout defers DiscountModal / HashScroll / BackToTop via client shell', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'app/layout.tsx'),
      'utf8'
    );
    // The eager imports should be gone; the shell should be wired in.
    expect(src).not.toMatch(/^import DiscountModal /m);
    expect(src).not.toMatch(/^import HashScroll /m);
    expect(src).not.toMatch(/^import BackToTop /m);
    expect(src).toMatch(/DeferredClientShell/);
  });

  test('DeferredClientShell dynamic-imports the three deferred widgets', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'components/DeferredClientShell.tsx'),
      'utf8'
    );
    expect(src).toMatch(/['"]use client['"]/);
    expect(src).toMatch(/dynamic\(\(\) => import\(['"]\.\/DiscountModal['"]\)/);
    expect(src).toMatch(/dynamic\(\(\) => import\(['"]\.\/HashScroll['"]\)/);
    expect(src).toMatch(/dynamic\(\(\) => import\(['"]\.\/BackToTop['"]\)/);
    expect(src).toMatch(/ssr:\s*false/);
  });
});
