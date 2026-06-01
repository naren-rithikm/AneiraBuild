import { describe, expect, test } from 'vitest';
import { safeReturnTo } from '@/lib/auth/return-to';

describe('safeReturnTo', () => {
  test('defaults to /account on null/undefined/empty', () => {
    expect(safeReturnTo(null)).toBe('/account');
    expect(safeReturnTo(undefined)).toBe('/account');
    expect(safeReturnTo('')).toBe('/account');
  });

  test('accepts well-formed same-origin paths', () => {
    expect(safeReturnTo('/account/orders')).toBe('/account/orders');
    expect(safeReturnTo('/shop/everyday-gold')).toBe('/shop/everyday-gold');
  });

  test('rejects protocol-relative URLs (//evil.com)', () => {
    expect(safeReturnTo('//evil.com/path')).toBe('/account');
    expect(safeReturnTo('//evil.com')).toBe('/account');
  });

  test('rejects backslash-prefixed paths (browser normalisation attack)', () => {
    expect(safeReturnTo('/\\evil.com')).toBe('/account');
    expect(safeReturnTo('\\evil.com')).toBe('/account');
  });

  test('rejects scheme-like prefixes (no leading slash)', () => {
    expect(safeReturnTo('https://evil.com/path')).toBe('/account');
    expect(safeReturnTo('javascript:alert(1)')).toBe('/account');
  });

  test('caps length at 512 to prevent log flooding', () => {
    const long = '/' + 'a'.repeat(512);
    expect(safeReturnTo(long)).toBe('/account');
    const ok = '/' + 'a'.repeat(510);
    expect(safeReturnTo(ok)).toBe(ok);
  });
});
