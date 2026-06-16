import { describe, expect, test } from 'vitest';
import { cleanProductHtml } from '@/lib/cms/sanitize';

describe('cleanProductHtml', () => {
  test('keeps common Shopify formatting tags', () => {
    const html =
      '<p>An <strong>18kt</strong> piece.</p><ul><li>BIS hallmarked</li><li>Lab diamond</li></ul>';
    const out = cleanProductHtml(html);
    expect(out).toContain('<p>');
    expect(out).toContain('<strong>18kt</strong>');
    expect(out).toContain('<ul>');
    expect(out).toContain('<li>BIS hallmarked</li>');
  });

  test('strips scripts, styles and event handlers', () => {
    const html =
      '<p onclick="steal()">Hi</p><script>alert(1)</script><style>*{}</style>';
    const out = cleanProductHtml(html);
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<style');
    expect(out).not.toContain('onclick');
    expect(out).toContain('Hi');
  });

  test('adds rel=noopener to links', () => {
    const out = cleanProductHtml('<a href="https://x.com">link</a>');
    expect(out).toContain('href="https://x.com"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  test('returns empty string for null/empty input', () => {
    expect(cleanProductHtml(null)).toBe('');
    expect(cleanProductHtml('')).toBe('');
    expect(cleanProductHtml(undefined)).toBe('');
  });
});
