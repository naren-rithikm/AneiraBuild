import { describe, test, expect } from 'vitest';
import { formatInvoiceNumber } from '@/lib/invoices/numbering';

describe('formatInvoiceNumber', () => {
  test('pads to 4 digits up to 9999', () => {
    expect(formatInvoiceNumber('ANE', '2026-27', 1)).toBe('ANE/2026-27/0001');
    expect(formatInvoiceNumber('ANE', '2026-27', 42)).toBe('ANE/2026-27/0042');
    expect(formatInvoiceNumber('ANE', '2026-27', 9999)).toBe('ANE/2026-27/9999');
  });

  test('grows past 9999', () => {
    expect(formatInvoiceNumber('ANE', '2026-27', 10_000)).toBe('ANE/2026-27/10000');
  });

  test('respects custom prefix', () => {
    expect(formatInvoiceNumber('LTM', '2026-27', 1)).toBe('LTM/2026-27/0001');
  });

  test('output stays under CGST Rule 46(b) 16-char ceiling at seq 9999', () => {
    expect(formatInvoiceNumber('ANE', '2026-27', 9999).length).toBeLessThanOrEqual(16);
  });
});
